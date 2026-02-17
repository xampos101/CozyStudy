"""Add background_image_url to study_rooms."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0008_add_background_image_to_study_rooms"
down_revision = "0007_add_break_duration_to_study_rooms"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "study_rooms",
        sa.Column("background_image_url", sa.String(length=500), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("study_rooms", "background_image_url")
