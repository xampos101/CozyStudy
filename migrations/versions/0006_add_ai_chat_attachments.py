"""Add ai_chat_attachments table for direct file uploads to chat sessions."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "0006_add_ai_chat_attachments"
down_revision = "0005_add_rag_fields_to_note_attachments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Add ai_chat_attachments table."""
    op.create_table(
        "ai_chat_attachments",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column(
            "session_id",
            UUID(as_uuid=True),
            sa.ForeignKey("ai_chat_sessions.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("file_path", sa.Text(), nullable=False),
        sa.Column("file_size", sa.BigInteger(), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        
        # RAG fields for PDF indexing (same as note_attachments)
        sa.Column("is_indexed", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("vector_index_path", sa.Text(), nullable=True),
        sa.Column("text_chunk_count", sa.Integer(), nullable=True),
        sa.Column("index_error", sa.Text(), nullable=True),
        
        sa.CheckConstraint("file_size > 0 AND file_size <= 10485760", name="ai_chat_att_file_size_limit"),
    )
    
    op.create_index(
        "idx_ai_chat_attachments_session",
        "ai_chat_attachments",
        ["session_id"],
    )
    
    op.create_index(
        "idx_ai_chat_attachments_indexed",
        "ai_chat_attachments",
        ["is_indexed"],
    )


def downgrade() -> None:
    """Remove ai_chat_attachments table."""
    op.drop_index("idx_ai_chat_attachments_indexed", table_name="ai_chat_attachments")
    op.drop_index("idx_ai_chat_attachments_session", table_name="ai_chat_attachments")
    op.drop_table("ai_chat_attachments")
