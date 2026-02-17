"""Add break_duration_minutes to study_rooms."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0007_add_break_duration_to_study_rooms"
down_revision = "0006_add_ai_chat_attachments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "study_rooms",
        sa.Column("break_duration_minutes", sa.Integer(), nullable=False, server_default="5"),
    )
    op.create_check_constraint(
        "study_rooms_break_duration_range",
        "study_rooms",
        "break_duration_minutes > 0 AND break_duration_minutes <= 60",
    )


def downgrade() -> None:
    op.drop_constraint("study_rooms_break_duration_range", "study_rooms", type_="check")
    op.drop_column("study_rooms", "break_duration_minutes")
