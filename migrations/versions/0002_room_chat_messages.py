"""Add room_chat_messages table."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "0002_room_chat_messages"
down_revision = "0001_init_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "room_chat_messages",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("room_id", UUID(as_uuid=True), sa.ForeignKey("study_rooms.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("idx_room_chat_messages_room", "room_chat_messages", ["room_id"])
    op.create_index("idx_room_chat_messages_room_created", "room_chat_messages", ["room_id", "created_at"])


def downgrade() -> None:
    op.drop_index("idx_room_chat_messages_room_created", table_name="room_chat_messages")
    op.drop_index("idx_room_chat_messages_room", table_name="room_chat_messages")
    op.drop_table("room_chat_messages")
