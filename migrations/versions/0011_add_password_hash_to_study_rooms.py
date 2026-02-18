"""Add password_hash to study_rooms for private room join password."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0011_add_password_hash_to_study_rooms"
down_revision = "0010_add_room_notebooklm_ai"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "study_rooms",
        sa.Column("password_hash", sa.String(length=255), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("study_rooms", "password_hash")
