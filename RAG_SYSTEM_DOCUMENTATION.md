# RAG System Implementation - Complete

## Overview

Successfully implemented a custom, local RAG (Retrieval-Augmented Generation) system for PDF analysis in CozyStudy, similar to NotebookLM. The system uses:

- **PyMuPDF (fitz)**: PDF text extraction
- **sentence-transformers**: Local embedding generation (all-MiniLM-L6-v2)
- **FAISS**: Local vector storage and similarity search
- **Groq API**: LLM reasoning (Llama 3 or Google Gemini Flash)

## Architecture

### 1. PDF Upload → Automatic Indexing
When a user uploads a PDF to a note:
1. File is validated and saved to disk
2. Background task triggers RAG indexing
3. Text is extracted from PDF
4. Text is chunked (1000 chars with 100 char overlap)
5. Embeddings are generated locally
6. FAISS index is created and saved
7. Chunks are stored as JSON for retrieval
8. Database is updated with indexing status

### 2. AI Chat → RAG Retrieval
When a user chats with a note that has indexed PDFs:
1. User query is received
2. System finds all indexed PDF attachments for the note
3. For each PDF, relevant chunks are retrieved using FAISS similarity search (top 3)
4. Chunks are injected into the AI's context
5. AI responds using both note content and PDF context

## Files Created/Modified

### New Files
1. `cozystudy/app/application/services/rag_service.py` - Core RAG service
2. `migrations/versions/0005_add_rag_fields_to_note_attachments.py` - DB migration

### Modified Files
1. `requirements.txt` - Added PyMuPDF, sentence-transformers, faiss-cpu, numpy
2. `cozystudy/app/config.py` - Added RAG configuration (vector_storage_dir, groq_api_key, embedding_model_name)
3. `.env` - Added RAG environment variables
4. `cozystudy/app/infrastructure/database/models/note.py` - Added RAG fields to NoteAttachmentModel
5. `cozystudy/app/infrastructure/database/repositories/note_repository.py` - Added RAG repository methods
6. `cozystudy/app/presentation/api/v1/notes.py` - Added background PDF indexing on upload
7. `cozystudy/app/application/use_cases/ai/chat_with_note.py` - Extended chat to use RAG retrieval
8. `cozystudy/app/presentation/schemas/note.py` - Added RAG fields to API schema

## Environment Variables

Add to `.env`:

```env
# RAG Configuration
VECTOR_STORAGE_DIR=./data/vector_storage
GROQ_API_KEY=<your-groq-api-key>
EMBEDDING_MODEL_NAME=all-MiniLM-L6-v2
```

## Database Schema Changes

New fields added to `note_attachments` table:
- `is_indexed` (boolean): Whether PDF has been indexed
- `vector_index_path` (text): Path to FAISS index file
- `text_chunk_count` (integer): Number of chunks extracted
- `index_error` (text): Error message if indexing failed

## Setup Instructions

### 1. Install Dependencies
```bash
pip install -r requirements.txt
```

This will install:
- PyMuPDF>=1.23.0
- sentence-transformers>=2.2.0
- faiss-cpu>=1.7.4
- numpy>=1.24.0

### 2. Run Database Migration
```bash
alembic upgrade head
```

### 3. Create Vector Storage Directory
The directory will be auto-created, but you can pre-create it:
```bash
mkdir -p ./data/vector_storage
```

### 4. Start the Application
```bash
uvicorn cozystudy.app.main:app --reload
```

## Usage

### 1. Upload PDF to Note
```bash
POST /api/v1/notes/{note_id}/attachments
Content-Type: multipart/form-data
file: [PDF file]
```

Response includes indexing status:
```json
{
  "id": "uuid",
  "file_name": "lecture.pdf",
  "mime_type": "application/pdf",
  "is_indexed": false,  // Initially false, becomes true after background processing
  "text_chunk_count": null,
  "index_error": null
}
```

### 2. Chat with Note (PDF Context Included)
```bash
POST /api/v1/ai/chat
{
  "prompt": "What are the key concepts in this lecture?",
  "note_id": "uuid"
}
```

The AI will automatically retrieve relevant chunks from indexed PDFs and use them to answer.

## How It Works

### PDF Indexing Pipeline
1. **Extract**: PyMuPDF extracts text from all PDF pages
2. **Chunk**: Text is split into 1000-char chunks with 100-char overlap
3. **Embed**: sentence-transformers generates 384-dim embeddings (all-MiniLM-L6-v2)
4. **Index**: FAISS creates an L2 index for similarity search
5. **Store**: Index saved as `{attachment_id}.faiss`, chunks as `{attachment_id}_chunks.json`

### Retrieval Pipeline
1. **Query**: User sends a question to AI
2. **Embed Query**: Same embedding model encodes the question
3. **Search**: FAISS finds top 3 most similar chunks (L2 distance)
4. **Context**: Chunks are added to AI prompt as "PDF_CONTEXT"
5. **Generate**: AI responds using retrieved context

## System Prompt

The AI tutor system prompt:
```
You are CozyStudy, an AI study assistant and tutor.
Help students understand concepts, answer questions, and learn effectively.
Be clear, patient, and encouraging. Break down complex topics into manageable parts.
If the user asks about a note or PDF, use the provided context to answer accurately.
If you don't know something, say so honestly.
Never provide dangerous, harmful, or unethical content.
```

## Storage Structure

```
./data/
├── uploads/
│   └── {note_id}/
│       └── {timestamp}_{filename}.pdf
└── vector_storage/
    ├── {attachment_id}.faiss          # FAISS index
    └── {attachment_id}_chunks.json    # Text chunks
```

## API Response Examples

### Attachment with Successful Indexing
```json
{
  "id": "123e4567-e89b-12d3-a456-426614174000",
  "file_name": "machine_learning.pdf",
  "file_path": "123e4567-e89b-12d3-a456-426614174000/20260208_123456_machine_learning.pdf",
  "file_size": 2048576,
  "mime_type": "application/pdf",
  "uploaded_at": "2026-02-08T12:34:56Z",
  "is_indexed": true,
  "text_chunk_count": 42,
  "index_error": null
}
```

### Attachment with Indexing Error
```json
{
  "id": "123e4567-e89b-12d3-a456-426614174001",
  "file_name": "encrypted.pdf",
  "file_path": "123e4567-e89b-12d3-a456-426614174001/20260208_123456_encrypted.pdf",
  "file_size": 1024000,
  "mime_type": "application/pdf",
  "uploaded_at": "2026-02-08T12:35:00Z",
  "is_indexed": false,
  "text_chunk_count": null,
  "index_error": "PDF is encrypted and cannot be processed"
}
```

## Performance Considerations

1. **Embedding Model Loading**: The first request loads the model (~100MB), subsequent requests use cached model
2. **PDF Processing**: Background task prevents blocking the upload response
3. **Vector Search**: FAISS L2 index is fast for small-medium datasets (< 100k vectors)
4. **Memory Usage**: Each embedding is 384 dimensions × 4 bytes = ~1.5KB per chunk

## Error Handling

The system gracefully handles:
- Encrypted PDFs (returns error message)
- Empty PDFs (returns error message)
- Corrupted files (returns error message)
- Failed indexing (stored in `index_error` field)
- Missing FAISS index (logs warning, continues without RAG)

## Logging

Key log events:
- `rag_loading_model`: Embedding model initialization
- `rag_extracting_text`: PDF text extraction started
- `rag_text_extracted`: Extraction completed
- `rag_chunked_text`: Text chunking completed
- `rag_generating_embeddings`: Embedding generation started
- `rag_embeddings_generated`: Embeddings ready
- `rag_index_created`: FAISS index saved
- `rag_indexing_started`: Background indexing task started
- `rag_indexing_completed`: Indexing successful
- `rag_indexing_failed`: Indexing error
- `rag_chat_retrieving`: RAG retrieval during chat
- `rag_retrieval_error`: Retrieval error

## Future Enhancements

Potential improvements:
1. **Async Embedding**: Use async sentence-transformers for better performance
2. **Chunk Caching**: Store chunks in Redis for faster retrieval
3. **Hybrid Search**: Combine keyword search (BM25) with semantic search
4. **Multi-PDF Queries**: Better handling of multiple PDFs per note
5. **Reranking**: Use a cross-encoder to rerank retrieved chunks
6. **Streaming**: Stream AI responses for better UX
7. **Vector DB**: Migrate to Qdrant or Weaviate for production scale

## Testing

To test the RAG system:

1. Upload a PDF to a note
2. Wait a few seconds for indexing (check logs)
3. Query the attachment status to verify `is_indexed: true`
4. Ask a question related to the PDF content
5. Verify the AI uses PDF context in its response

Example test PDF content and query:
- PDF: "The capital of France is Paris. Paris has a population of 2.1 million."
- Query: "What is the capital of France?"
- Expected: AI mentions Paris and may include population details

## Troubleshooting

### "FAISS library not available"
- Run: `pip install faiss-cpu`

### "Embedding model download fails"
- Check internet connection (first run downloads model from HuggingFace)
- Ensure ~100MB free space in `~/.cache/huggingface/`

### "PDF is encrypted"
- Cannot process password-protected PDFs
- User needs to provide unencrypted version

### "No text chunks extracted"
- PDF may be image-based (scanned) with no text layer
- Consider adding OCR support (tesseract) for future

## Security Notes

1. **File Validation**: All uploads validated for MIME type and size
2. **Path Traversal**: File storage uses secure path handling
3. **Access Control**: RAG retrieval only for authenticated user's notes
4. **Rate Limiting**: AI chat has rate limits (50 req/hour per user)
5. **LLM Safety**: System prompt includes safety instructions

## Cost Considerations

- **Embedding**: FREE (local sentence-transformers)
- **Vector Storage**: FREE (local FAISS)
- **LLM**: Uses Groq API (free tier: 14.4k req/day) or Gemini Flash (free tier)

## Conclusion

The RAG system is fully integrated and ready for use. Users can now:
1. Upload PDFs to their notes
2. Ask questions about PDF content
3. Get accurate answers powered by semantic search and AI

The system runs entirely locally except for the LLM API call, making it cost-effective and privacy-friendly.
