"""Add RAG fields to note_attachments for PDF indexing."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0005_add_rag_fields_to_note_attachments"
down_revision = "0004_forum_comment_threads_attachments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Add RAG-specific fields to note_attachments table."""
    # Add is_indexed boolean flag (whether PDF has been processed)
    op.add_column(
        "note_attachments",
        sa.Column(
            "is_indexed",
            sa.Boolean(),
            nullable=False,
            server_default="false",
        ),
    )
    
    # Add vector_index_path to store the FAISS index file path
    op.add_column(
        "note_attachments",
        sa.Column(
            "vector_index_path",
            sa.Text(),
            nullable=True,
        ),
    )
    
    # Add text_chunk_count to track number of chunks extracted
    op.add_column(
        "note_attachments",
        sa.Column(
            "text_chunk_count",
            sa.Integer(),
            nullable=True,
        ),
    )
    
    # Add index_error to store any error message during indexing
    op.add_column(
        "note_attachments",
        sa.Column(
            "index_error",
            sa.Text(),
            nullable=True,
        ),
    )
    
    # Add index for querying indexed PDFs
    op.create_index(
        "idx_note_attachments_indexed",
        "note_attachments",
        ["is_indexed"],
    )


def downgrade() -> None:
    """Remove RAG fields from note_attachments table."""
    op.drop_index("idx_note_attachments_indexed", table_name="note_attachments")
    op.drop_column("note_attachments", "index_error")
    op.drop_column("note_attachments", "text_chunk_count")
    op.drop_column("note_attachments", "vector_index_path")
    op.drop_column("note_attachments", "is_indexed")
