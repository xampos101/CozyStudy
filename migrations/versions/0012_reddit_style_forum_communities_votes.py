"""Reddit-style forum: communities, post/comment votes (up/down), score. Replaces likes."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "0012_reddit_style_forum_communities_votes"
down_revision = "0011_add_password_hash_to_study_rooms"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ----- 1. Communities -----
    op.create_table(
        "forum_communities",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("slug", sa.String(100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "owner_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("slug", name="uq_forum_communities_slug"),
    )
    op.create_index("idx_forum_communities_slug", "forum_communities", ["slug"])
    op.execute(
        "CREATE TRIGGER update_forum_communities_updated_at "
        "BEFORE UPDATE ON forum_communities "
        "FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()"
    )

    op.add_column(
        "forum_posts",
        sa.Column(
            "community_id",
            UUID(as_uuid=True),
            sa.ForeignKey("forum_communities.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("idx_forum_posts_community", "forum_posts", ["community_id"])

    # ----- 2. Post votes (replace likes) -----
    op.create_table(
        "forum_post_votes",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column(
            "post_id",
            UUID(as_uuid=True),
            sa.ForeignKey("forum_posts.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "user_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("value", sa.SmallInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("value IN (1, -1)", name="ck_forum_post_votes_value"),
        sa.UniqueConstraint("post_id", "user_id", name="uq_forum_post_votes_post_user"),
    )
    op.create_index("idx_forum_post_votes_post", "forum_post_votes", ["post_id"])
    op.create_index("idx_forum_post_votes_user", "forum_post_votes", ["user_id"])

    # Migrate existing likes to votes (value = 1)
    op.execute(
        """
        INSERT INTO forum_post_votes (id, post_id, user_id, value)
        SELECT gen_random_uuid(), post_id, user_id, 1
        FROM forum_post_likes
        ON CONFLICT (post_id, user_id) DO NOTHING
        """
    )

    # Add score column and backfill from votes
    op.add_column(
        "forum_posts",
        sa.Column("score", sa.Integer(), nullable=False, server_default="0"),
    )
    op.execute(
        """
        UPDATE forum_posts p
        SET score = COALESCE(
            (SELECT SUM(v.value) FROM forum_post_votes v WHERE v.post_id = p.id),
            0
        )
        """
    )

    # Drop like trigger and table, then like_count
    op.execute("DROP TRIGGER IF EXISTS forum_post_like_count_trigger ON forum_post_likes")
    op.execute("DROP FUNCTION IF EXISTS update_forum_post_like_count()")
    op.drop_table("forum_post_likes")
    op.drop_column("forum_posts", "like_count")

    # Trigger to maintain forum_posts.score from forum_post_votes
    op.execute(
        """
        CREATE OR REPLACE FUNCTION update_forum_post_score()
        RETURNS TRIGGER AS $$
        BEGIN
          IF TG_OP = 'INSERT' THEN
            UPDATE forum_posts SET score = score + NEW.value WHERE id = NEW.post_id;
            RETURN NEW;
          ELSIF TG_OP = 'DELETE' THEN
            UPDATE forum_posts SET score = score - OLD.value WHERE id = OLD.post_id;
            RETURN OLD;
          ELSIF TG_OP = 'UPDATE' THEN
            UPDATE forum_posts SET score = score - OLD.value + NEW.value WHERE id = NEW.post_id;
            RETURN NEW;
          END IF;
          RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE TRIGGER forum_post_score_trigger
        AFTER INSERT OR DELETE OR UPDATE ON forum_post_votes
        FOR EACH ROW EXECUTE FUNCTION update_forum_post_score()
        """
    )

    # Indexes for sort (community_id + created_at DESC, community_id + score DESC)
    op.execute(
        "CREATE INDEX idx_forum_posts_community_created ON forum_posts (community_id, created_at DESC)"
    )
    op.execute(
        "CREATE INDEX idx_forum_posts_community_score ON forum_posts (community_id, score DESC)"
    )

    # ----- 3. Comment votes (replace comment likes) -----
    op.add_column(
        "forum_post_comments",
        sa.Column("score", sa.Integer(), nullable=False, server_default="0"),
    )

    op.create_table(
        "forum_post_comment_votes",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column(
            "comment_id",
            UUID(as_uuid=True),
            sa.ForeignKey("forum_post_comments.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "user_id",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("value", sa.SmallInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("value IN (1, -1)", name="ck_forum_comment_votes_value"),
        sa.UniqueConstraint("comment_id", "user_id", name="uq_forum_comment_votes_comment_user"),
    )
    op.create_index("idx_forum_comment_votes_comment", "forum_post_comment_votes", ["comment_id"])
    op.create_index("idx_forum_comment_votes_user", "forum_post_comment_votes", ["user_id"])

    # Migrate comment likes to comment votes
    op.execute(
        """
        INSERT INTO forum_post_comment_votes (id, comment_id, user_id, value)
        SELECT gen_random_uuid(), comment_id, user_id, 1
        FROM forum_post_comment_likes
        ON CONFLICT (comment_id, user_id) DO NOTHING
        """
    )
    op.execute(
        """
        UPDATE forum_post_comments c
        SET score = COALESCE(
            (SELECT SUM(v.value) FROM forum_post_comment_votes v WHERE v.comment_id = c.id),
            0
        )
        """
    )

    op.execute("DROP TRIGGER IF EXISTS forum_comment_like_count_trigger ON forum_post_comment_likes")
    op.execute("DROP FUNCTION IF EXISTS update_forum_comment_like_count()")
    op.drop_table("forum_post_comment_likes")
    op.drop_column("forum_post_comments", "like_count")

    op.execute(
        """
        CREATE OR REPLACE FUNCTION update_forum_comment_score()
        RETURNS TRIGGER AS $$
        BEGIN
          IF TG_OP = 'INSERT' THEN
            UPDATE forum_post_comments SET score = score + NEW.value WHERE id = NEW.comment_id;
            RETURN NEW;
          ELSIF TG_OP = 'DELETE' THEN
            UPDATE forum_post_comments SET score = score - OLD.value WHERE id = OLD.comment_id;
            RETURN OLD;
          ELSIF TG_OP = 'UPDATE' THEN
            UPDATE forum_post_comments SET score = score - OLD.value + NEW.value WHERE id = NEW.comment_id;
            RETURN NEW;
          END IF;
          RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE TRIGGER forum_comment_score_trigger
        AFTER INSERT OR DELETE OR UPDATE ON forum_post_comment_votes
        FOR EACH ROW EXECUTE FUNCTION update_forum_comment_score()
        """
    )


def downgrade() -> None:
    # Comment votes: restore like_count and forum_post_comment_likes
    op.execute("DROP TRIGGER IF EXISTS forum_comment_score_trigger ON forum_post_comment_votes")
    op.execute("DROP FUNCTION IF EXISTS update_forum_comment_score()")

    op.add_column(
        "forum_post_comments",
        sa.Column("like_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.execute(
        """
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
        $$ LANGUAGE plpgsql
        """
    )
    op.create_table(
        "forum_post_comment_likes",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("comment_id", UUID(as_uuid=True), sa.ForeignKey("forum_post_comments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("comment_id", "user_id", name="uq_forum_comment_likes_comment_user"),
    )
    op.execute(
        """
        INSERT INTO forum_post_comment_likes (id, comment_id, user_id)
        SELECT gen_random_uuid(), comment_id, user_id FROM forum_post_comment_votes WHERE value = 1
        """
    )
    op.execute(
        """
        UPDATE forum_post_comments c
        SET like_count = (SELECT COUNT(*) FROM forum_post_comment_likes WHERE comment_id = c.id)
        """
    )
    op.execute(
        "CREATE TRIGGER forum_comment_like_count_trigger "
        "AFTER INSERT OR DELETE ON forum_post_comment_likes "
        "FOR EACH ROW EXECUTE FUNCTION update_forum_comment_like_count()"
    )
    op.drop_table("forum_post_comment_votes")
    op.drop_column("forum_post_comments", "score")

    # Post votes: restore like_count and forum_post_likes
    op.execute("DROP TRIGGER IF EXISTS forum_post_score_trigger ON forum_post_votes")
    op.execute("DROP FUNCTION IF EXISTS update_forum_post_score()")

    op.add_column(
        "forum_posts",
        sa.Column("like_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.execute(
        """
        UPDATE forum_posts p
        SET like_count = (SELECT COUNT(*) FROM forum_post_votes WHERE post_id = p.id AND value = 1)
        """
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION update_forum_post_like_count()
        RETURNS TRIGGER AS $$
        BEGIN
          IF TG_OP = 'INSERT' THEN
            UPDATE forum_posts SET like_count = like_count + 1 WHERE id = NEW.post_id;
            RETURN NEW;
          ELSIF TG_OP = 'DELETE' THEN
            UPDATE forum_posts SET like_count = GREATEST(like_count - 1, 0) WHERE id = OLD.post_id;
            RETURN OLD;
          END IF;
          RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.create_table(
        "forum_post_likes",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("post_id", UUID(as_uuid=True), sa.ForeignKey("forum_posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("post_id", "user_id", name="uq_forum_post_likes_post_user"),
    )
    op.execute(
        """
        INSERT INTO forum_post_likes (id, post_id, user_id)
        SELECT gen_random_uuid(), post_id, user_id FROM forum_post_votes WHERE value = 1
        """
    )
    op.execute(
        "CREATE TRIGGER forum_post_like_count_trigger "
        "AFTER INSERT OR DELETE ON forum_post_likes "
        "FOR EACH ROW EXECUTE FUNCTION update_forum_post_like_count()"
    )
    op.drop_index("idx_forum_posts_community_score", table_name="forum_posts")
    op.drop_index("idx_forum_posts_community_created", table_name="forum_posts")
    op.drop_table("forum_post_votes")
    op.drop_column("forum_posts", "score")

    # Communities
    op.drop_index("idx_forum_posts_community", table_name="forum_posts")
    op.drop_column("forum_posts", "community_id")
    op.execute("DROP TRIGGER IF EXISTS update_forum_communities_updated_at ON forum_communities")
    op.drop_index("idx_forum_communities_slug", table_name="forum_communities")
    op.drop_table("forum_communities")
