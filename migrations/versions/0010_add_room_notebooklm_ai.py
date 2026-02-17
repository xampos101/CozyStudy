"""Add Room NotebookLM-style AI tables and session scope."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0010_add_room_notebooklm_ai"
down_revision = "0009_add_data_protection_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("ai_chat_messages", sa.Column("citations_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True))

    op.add_column("ai_chat_sessions", sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column(
        "ai_chat_sessions",
        sa.Column("scope", sa.String(length=20), nullable=False, server_default=sa.text("'personal'")),
    )
    op.create_foreign_key(
        "fk_ai_chat_sessions_room_id_study_rooms",
        "ai_chat_sessions",
        "study_rooms",
        ["room_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index("idx_ai_chat_sessions_room_scope", "ai_chat_sessions", ["room_id", "scope"])

    op.create_table(
        "room_knowledge_sources",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_type", sa.String(length=30), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("file_path", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default=sa.text("'ready'")),
        sa.Column("chunk_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.ForeignKeyConstraint(["room_id"], ["study_rooms.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_room_knowledge_sources_room", "room_knowledge_sources", ["room_id"])

    op.create_table(
        "room_knowledge_chunks",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("chunk_index", sa.Integer(), nullable=False),
        sa.Column("chunk_text", sa.Text(), nullable=False),
        sa.Column("page_number", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.ForeignKeyConstraint(["source_id"], ["room_knowledge_sources.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source_id", "chunk_index", name="uq_room_knowledge_chunks_source_idx"),
    )
    op.create_index("idx_room_knowledge_chunks_source", "room_knowledge_chunks", ["source_id"])

    op.create_table(
        "room_ai_artifacts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("artifact_type", sa.String(length=30), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("content_markdown", sa.Text(), nullable=True),
        sa.Column("content_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("audio_file_path", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.ForeignKeyConstraint(["room_id"], ["study_rooms.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_room_ai_artifacts_room_type", "room_ai_artifacts", ["room_id", "artifact_type"])


def downgrade() -> None:
    op.drop_index("idx_room_ai_artifacts_room_type", table_name="room_ai_artifacts")
    op.drop_table("room_ai_artifacts")

    op.drop_index("idx_room_knowledge_chunks_source", table_name="room_knowledge_chunks")
    op.drop_table("room_knowledge_chunks")

    op.drop_index("idx_room_knowledge_sources_room", table_name="room_knowledge_sources")
    op.drop_table("room_knowledge_sources")

    op.drop_index("idx_ai_chat_sessions_room_scope", table_name="ai_chat_sessions")
    op.drop_constraint("fk_ai_chat_sessions_room_id_study_rooms", "ai_chat_sessions", type_="foreignkey")
    op.drop_column("ai_chat_sessions", "scope")
    op.drop_column("ai_chat_sessions", "room_id")
    op.drop_column("ai_chat_messages", "citations_json")

