"""
RAG (Retrieval-Augmented Generation) service for PDF analysis.

This service handles:
- PDF text extraction using PyMuPDF
- Text chunking with overlap
- Generating embeddings using sentence-transformers
- FAISS vector indexing and similarity search
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any
from uuid import UUID

import fitz  # PyMuPDF
import numpy as np
from sentence_transformers import SentenceTransformer

# FAISS CPU imports
try:
    import faiss
except ImportError:
    faiss = None  # type: ignore[assignment]

from cozystudy.app.config import Settings

_log = logging.getLogger(__name__)


class RAGService:
    """
    Service for PDF-based Retrieval-Augmented Generation.
    
    Uses:
    - PyMuPDF for PDF text extraction
    - sentence-transformers for embeddings (all-MiniLM-L6-v2 by default)
    - FAISS for vector similarity search
    """

    def __init__(self, settings: Settings) -> None:
        """
        Initialize RAG service with settings.
        
        Args:
            settings: Application settings containing vector_storage_dir and embedding_model_name
        """
        if faiss is None:
            raise RuntimeError("FAISS library not available. Install faiss-cpu.")
        
        self.settings = settings
        self.vector_storage_dir = Path(settings.vector_storage_dir)
        self.vector_storage_dir.mkdir(parents=True, exist_ok=True)
        
        # Load embedding model (cached after first load)
        model_name = settings.embedding_model_name
        _log.info("rag_loading_model", model=model_name)
        self.embedding_model = SentenceTransformer(model_name)
        self.embedding_dim = self.embedding_model.get_sentence_embedding_dimension()
        _log.info("rag_model_loaded", model=model_name, dim=self.embedding_dim)

    def extract_text_from_pdf(self, pdf_path: str | Path) -> str:
        """
        Extract all text from a PDF file using PyMuPDF.
        
        Args:
            pdf_path: Path to the PDF file
            
        Returns:
            Extracted text as a single string
            
        Raises:
            ValueError: If PDF is encrypted or cannot be read
            RuntimeError: If extraction fails
        """
        pdf_path = Path(pdf_path)
        if not pdf_path.exists():
            raise FileNotFoundError(f"PDF file not found: {pdf_path}")
        
        _log.info("rag_extracting_text", path=str(pdf_path))
        
        try:
            doc = fitz.open(pdf_path)
            
            # Check if encrypted
            if doc.is_encrypted:
                doc.close()
                raise ValueError("PDF is encrypted and cannot be processed")
            
            # Extract text from all pages
            text_parts: list[str] = []
            for page_num in range(len(doc)):
                page = doc[page_num]
                page_text = page.get_text()
                if page_text.strip():
                    text_parts.append(page_text)
            
            doc.close()
            
            full_text = "\n\n".join(text_parts).strip()
            
            if not full_text:
                raise ValueError("PDF contains no extractable text")
            
            _log.info("rag_text_extracted", path=str(pdf_path), length=len(full_text))
            return full_text
            
        except fitz.FileDataError as e:
            raise RuntimeError(f"Failed to read PDF: {e}") from e
        except Exception as e:
            _log.exception("rag_extract_failed", path=str(pdf_path))
            raise

    def chunk_text(
        self,
        text: str,
        chunk_size: int = 1000,
        overlap: int = 100,
    ) -> list[str]:
        """
        Split text into overlapping chunks.
        
        Args:
            text: Full text to chunk
            chunk_size: Approximate size of each chunk in characters
            overlap: Number of characters to overlap between chunks
            
        Returns:
            List of text chunks
        """
        if chunk_size <= overlap:
            raise ValueError("chunk_size must be greater than overlap")
        
        chunks: list[str] = []
        start = 0
        text_len = len(text)
        
        while start < text_len:
            end = start + chunk_size
            chunk = text[start:end]
            
            # Only add non-empty chunks
            if chunk.strip():
                chunks.append(chunk)
            
            # Move forward by (chunk_size - overlap)
            start += (chunk_size - overlap)
        
        _log.info("rag_chunked_text", num_chunks=len(chunks), chunk_size=chunk_size, overlap=overlap)
        return chunks

    def generate_embeddings(self, texts: list[str]) -> np.ndarray:
        """
        Generate embeddings for a list of text chunks.
        
        Args:
            texts: List of text chunks
            
        Returns:
            Numpy array of embeddings (shape: [num_texts, embedding_dim])
        """
        if not texts:
            raise ValueError("Cannot generate embeddings for empty text list")
        
        _log.info("rag_generating_embeddings", num_texts=len(texts))
        embeddings = self.embedding_model.encode(
            texts,
            show_progress_bar=False,
            convert_to_numpy=True,
        )
        _log.info("rag_embeddings_generated", shape=embeddings.shape)
        return embeddings

    def create_faiss_index(
        self,
        embeddings: np.ndarray,
        attachment_id: UUID,
    ) -> Path:
        """
        Create and save a FAISS index for the given embeddings.
        
        Args:
            embeddings: Numpy array of embeddings
            attachment_id: UUID of the note attachment (used for filename)
            
        Returns:
            Path to the saved FAISS index file
        """
        if embeddings.shape[1] != self.embedding_dim:
            raise ValueError(
                f"Embedding dimension mismatch: expected {self.embedding_dim}, got {embeddings.shape[1]}"
            )
        
        # Create a flat L2 index (simple and efficient for small-medium datasets)
        index = faiss.IndexFlatL2(self.embedding_dim)
        index.add(embeddings.astype("float32"))
        
        # Save index to disk
        index_path = self.vector_storage_dir / f"{attachment_id}.faiss"
        faiss.write_index(index, str(index_path))
        
        _log.info("rag_index_created", path=str(index_path), vectors=embeddings.shape[0])
        return index_path

    def search_similar_chunks(
        self,
        query: str,
        attachment_id: UUID,
        top_k: int = 3,
    ) -> list[tuple[int, float]]:
        """
        Search for similar chunks in a FAISS index.
        
        Args:
            query: User query string
            attachment_id: UUID of the note attachment
            top_k: Number of top results to return
            
        Returns:
            List of (chunk_index, distance) tuples, sorted by similarity (lower distance = more similar)
            
        Raises:
            FileNotFoundError: If FAISS index file doesn't exist
        """
        index_path = self.vector_storage_dir / f"{attachment_id}.faiss"
        if not index_path.exists():
            raise FileNotFoundError(f"FAISS index not found: {index_path}")
        
        # Load index
        index = faiss.read_index(str(index_path))
        
        # Generate query embedding
        query_embedding = self.embedding_model.encode(
            [query],
            show_progress_bar=False,
            convert_to_numpy=True,
        )
        
        # Search
        distances, indices = index.search(query_embedding.astype("float32"), top_k)
        
        # Return as list of (index, distance) tuples
        results = [(int(idx), float(dist)) for idx, dist in zip(indices[0], distances[0])]
        
        _log.info(
            "rag_search_completed",
            attachment_id=str(attachment_id),
            query_len=len(query),
            top_k=top_k,
            results=len(results),
        )
        return results

    async def index_pdf_attachment(
        self,
        pdf_path: str | Path,
        attachment_id: UUID,
        chunk_size: int = 1000,
        overlap: int = 100,
    ) -> dict[str, Any]:
        """
        Full pipeline: extract text, chunk, embed, and index a PDF.
        
        Args:
            pdf_path: Path to the PDF file
            attachment_id: UUID of the note attachment
            chunk_size: Size of text chunks
            overlap: Overlap between chunks
            
        Returns:
            Dict with indexing metadata:
            {
                "success": bool,
                "index_path": str,
                "chunk_count": int,
                "error": str | None,
            }
        """
        try:
            # Step 1: Extract text
            text = self.extract_text_from_pdf(pdf_path)
            
            # Step 2: Chunk text
            chunks = self.chunk_text(text, chunk_size=chunk_size, overlap=overlap)
            
            if not chunks:
                return {
                    "success": False,
                    "index_path": None,
                    "chunk_count": 0,
                    "error": "No text chunks extracted from PDF",
                }
            
            # Step 3: Generate embeddings
            embeddings = self.generate_embeddings(chunks)
            
            # Step 4: Create and save FAISS index
            index_path = self.create_faiss_index(embeddings, attachment_id)
            
            # Step 5: Save chunks to disk for later retrieval
            chunks_path = self.vector_storage_dir / f"{attachment_id}_chunks.json"
            with open(chunks_path, "w", encoding="utf-8") as f:
                json.dump(chunks, f, ensure_ascii=False, indent=2)
            
            _log.info("rag_chunks_saved", path=str(chunks_path), count=len(chunks))
            
            return {
                "success": True,
                "index_path": str(index_path),
                "chunk_count": len(chunks),
                "chunks": chunks,  # Store chunks for retrieval
                "error": None,
            }
            
        except Exception as e:
            _log.exception("rag_indexing_failed", attachment_id=str(attachment_id), path=str(pdf_path))
            return {
                "success": False,
                "index_path": None,
                "chunk_count": 0,
                "error": str(e),
            }

    async def retrieve_relevant_chunks(
        self,
        query: str,
        attachment_id: UUID,
        chunks: list[str],
        top_k: int = 3,
    ) -> list[str]:
        """
        Retrieve the most relevant text chunks for a query.
        
        Args:
            query: User query
            attachment_id: UUID of the note attachment
            chunks: List of all text chunks (in original order)
            top_k: Number of chunks to retrieve
            
        Returns:
            List of relevant text chunks
        """
        try:
            results = self.search_similar_chunks(query, attachment_id, top_k=top_k)
            relevant_chunks = [chunks[idx] for idx, _ in results if idx < len(chunks)]
            return relevant_chunks
        except Exception as e:
            _log.exception("rag_retrieval_failed", attachment_id=str(attachment_id))
            return []
