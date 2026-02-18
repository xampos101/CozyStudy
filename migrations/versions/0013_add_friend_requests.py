"""Add friend_requests table for friends feature."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "0013_add_friend_requests"
down_revision = "0012_reddit_style_forum_communities_votes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "friend_requests",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column(
            "sender_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "receiver_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('pending', 'accepted', 'rejected')", name="ck_friend_requests_status"),
        sa.UniqueConstraint("sender_id", "receiver_id", name="uq_friend_requests_sender_receiver"),
    )
    op.create_index("idx_friend_requests_receiver_status", "friend_requests", ["receiver_id", "status"])
    op.create_index("idx_friend_requests_sender_status", "friend_requests", ["sender_id", "status"])


def downgrade() -> None:
    op.drop_index("idx_friend_requests_sender_status", table_name="friend_requests")
    op.drop_index("idx_friend_requests_receiver_status", table_name="friend_requests")
    op.drop_table("friend_requests")
