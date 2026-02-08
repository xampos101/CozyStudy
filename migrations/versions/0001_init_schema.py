"""
Initial CozyStudy schema.
"""

from __future__ import annotations

from pathlib import Path

from alembic import op


revision = "0001_init_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    """
    Apply initial schema by executing canonical SQL file.

    Returns:
        None
    """

    root = Path(__file__).resolve().parents[2]
    sql_path = root / "db" / "schema.sql"
    op.execute(sql_path.read_text(encoding="utf-8"))


def downgrade() -> None:
    """
    Drop all tables (best-effort downgrade).

    Returns:
        None
    """

    op.execute(
        """
        DROP TABLE IF EXISTS rate_limits CASCADE;
        DROP TABLE IF EXISTS refresh_tokens CASCADE;
        DROP TABLE IF EXISTS spotify_connections CASCADE;
        DROP TABLE IF EXISTS ai_chat_messages CASCADE;
        DROP TABLE IF EXISTS ai_chat_sessions CASCADE;
        DROP TABLE IF EXISTS pomodoro_sessions CASCADE;
        DROP TABLE IF EXISTS plan_items CASCADE;
        DROP TABLE IF EXISTS plan_lists CASCADE;
        DROP TABLE IF EXISTS todo_lists CASCADE;
        DROP TABLE IF EXISTS forum_post_likes CASCADE;
        DROP TABLE IF EXISTS forum_posts CASCADE;
        DROP TABLE IF EXISTS note_attachments CASCADE;
        DROP TABLE IF EXISTS notes CASCADE;
        DROP TABLE IF EXISTS room_members CASCADE;
        DROP TABLE IF EXISTS study_rooms CASCADE;
        DROP TABLE IF EXISTS users CASCADE;
        """
    )

