"""Add threaded replies and comment attachments for forum."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "0004_forum_comment_threads_attachments"
down_revision = "0003_forum_standalone_attachments_comments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add parent_comment_id to support threaded replies
    op.add_column(
        "forum_post_comments",
        sa.Column(
            "parent_comment_id",
            UUID(as_uuid=True),
            sa.ForeignKey("forum_post_comments.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index(
        "idx_forum_comments_parent",
        "forum_post_comments",
        ["parent_comment_id"],
    )
    op.create_index(
        "idx_forum_comments_post_parent_created",
        "forum_post_comments",
        ["post_id", "parent_comment_id", "created_at"],
    )

    # Add comment attachments table
    op.create_table(
        "forum_post_comment_attachments",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column(
            "comment_id",
            UUID(as_uuid=True),
            sa.ForeignKey("forum_post_comments.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("file_path", sa.Text(), nullable=False),
        sa.Column("file_size", sa.BigInteger(), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("file_size > 0 AND file_size <= 10485760", name="forum_comment_att_file_size_limit"),
        sa.CheckConstraint(
            "mime_type IN ("
            "'image/jpeg','image/png','image/gif','image/webp',"
            "'application/pdf','text/plain','text/markdown','application/json'"
            ")",
            name="forum_comment_att_allowed_mime_types",
        ),
    )
    op.create_index(
        "idx_forum_comment_attachments_comment",
        "forum_post_comment_attachments",
        ["comment_id"],
    )


def downgrade() -> None:
    op.drop_index("idx_forum_comment_attachments_comment", table_name="forum_post_comment_attachments")
    op.drop_table("forum_post_comment_attachments")
    op.drop_index("idx_forum_comments_post_parent_created", table_name="forum_post_comments")
    op.drop_index("idx_forum_comments_parent", table_name="forum_post_comments")
    op.drop_column("forum_post_comments", "parent_comment_id")
