"""Make forum_posts standalone, add forum attachments and comments tables."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "0003_forum_standalone_attachments_comments"
down_revision = "0002_room_chat_messages"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Make forum_posts.note_id nullable and add content column
    op.alter_column("forum_posts", "note_id", existing_type=UUID(as_uuid=True), nullable=True)
    op.add_column("forum_posts", sa.Column("content", sa.Text(), nullable=True))
    op.add_column(
        "forum_posts",
        sa.Column("comment_count", sa.Integer(), nullable=False, server_default="0"),
    )

    # 2. Forum post attachments table
    op.create_table(
        "forum_post_attachments",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("post_id", UUID(as_uuid=True), sa.ForeignKey("forum_posts.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("file_path", sa.Text(), nullable=False),
        sa.Column("file_size", sa.BigInteger(), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("idx_forum_post_attachments_post", "forum_post_attachments", ["post_id"])

    # 3. Forum post comments table
    op.create_table(
        "forum_post_comments",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("post_id", UUID(as_uuid=True), sa.ForeignKey("forum_posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("like_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("idx_forum_comments_post", "forum_post_comments", ["post_id"])
    op.create_index("idx_forum_comments_author", "forum_post_comments", ["author_id"])
    op.create_index("idx_forum_comments_created", "forum_post_comments", ["created_at"])

    # 4. Forum post comment likes table
    op.create_table(
        "forum_post_comment_likes",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("comment_id", UUID(as_uuid=True), sa.ForeignKey("forum_post_comments.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("comment_id", "user_id", name="uq_forum_comment_likes_comment_user"),
    )

    # 5. Triggers for comment count on forum_posts and like_count on comments
    op.execute("""
        CREATE OR REPLACE FUNCTION update_forum_post_comment_count()
        RETURNS TRIGGER AS $$
        BEGIN
          IF TG_OP = 'INSERT' THEN
            UPDATE forum_posts SET comment_count = comment_count + 1 WHERE id = NEW.post_id;
            RETURN NEW;
          ELSIF TG_OP = 'DELETE' THEN
            UPDATE forum_posts SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = OLD.post_id;
            RETURN OLD;
          END IF;
          RETURN NULL;
        END;
        $$ LANGUAGE plpgsql;
    """)
    op.execute("""
        CREATE TRIGGER forum_post_comment_count_trigger
          AFTER INSERT OR DELETE ON forum_post_comments
          FOR EACH ROW EXECUTE FUNCTION update_forum_post_comment_count();
    """)

    op.execute("""
        CREATE OR REPLACE FUNCTION update_forum_comment_like_count()
        RETURNS TRIGGER AS $$
        BEGIN
          IF TG_OP = 'INSERT' THEN
            UPDATE forum_post_comments SET like_count = like_count + 1 WHERE id = NEW.comment_id;
            RETURN NEW;
          ELSIF TG_OP = 'DELETE' THEN
            UPDATE forum_post_comments SET like_count = GREATEST(like_count - 1, 0) WHERE id = OLD.comment_id;
            RETURN OLD;
          END IF;
          RETURN NULL;
        END;
        $$ LANGUAGE plpgsql;
    """)
    op.execute("""
        CREATE TRIGGER forum_comment_like_count_trigger
          AFTER INSERT OR DELETE ON forum_post_comment_likes
          FOR EACH ROW EXECUTE FUNCTION update_forum_comment_like_count();
    """)

    op.execute("""
        CREATE TRIGGER update_forum_comments_updated_at
          BEFORE UPDATE ON forum_post_comments
          FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS update_forum_comments_updated_at ON forum_post_comments")
    op.execute("DROP TRIGGER IF EXISTS forum_comment_like_count_trigger ON forum_post_comment_likes")
    op.execute("DROP FUNCTION IF EXISTS update_forum_comment_like_count()")
    op.execute("DROP TRIGGER IF EXISTS forum_post_comment_count_trigger ON forum_post_comments")
    op.execute("DROP FUNCTION IF EXISTS update_forum_post_comment_count()")
    op.drop_table("forum_post_comment_likes")
    op.drop_table("forum_post_comments")
    op.drop_index("idx_forum_post_attachments_post", table_name="forum_post_attachments")
    op.drop_table("forum_post_attachments")
    op.drop_column("forum_posts", "comment_count")
    op.drop_column("forum_posts", "content")
    op.alter_column("forum_posts", "note_id", existing_type=UUID(as_uuid=True), nullable=False)
