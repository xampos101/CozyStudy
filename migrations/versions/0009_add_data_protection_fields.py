"""Add data protection fields and compliance tables."""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0009_add_data_protection_fields"
down_revision = "0008_add_background_image_to_study_rooms"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Notes
    op.add_column("notes", sa.Column("title_encrypted", sa.Text(), nullable=True))
    op.add_column("notes", sa.Column("content_encrypted", sa.Text(), nullable=True))
    op.add_column(
        "notes",
        sa.Column("is_encrypted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )

    # Room chat
    op.add_column("room_chat_messages", sa.Column("content_encrypted", sa.Text(), nullable=True))
    op.add_column(
        "room_chat_messages",
        sa.Column("is_encrypted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )

    # AI chat
    op.add_column("ai_chat_messages", sa.Column("content_encrypted", sa.Text(), nullable=True))
    op.add_column(
        "ai_chat_messages",
        sa.Column("is_encrypted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )

    # Forum posts/comments
    op.add_column("forum_posts", sa.Column("content_encrypted", sa.Text(), nullable=True))
    op.add_column(
        "forum_posts",
        sa.Column("is_encrypted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("forum_post_comments", sa.Column("content_encrypted", sa.Text(), nullable=True))
    op.add_column(
        "forum_post_comments",
        sa.Column("is_encrypted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )

    # Users personal fields
    op.add_column("users", sa.Column("email_encrypted", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("full_name_encrypted", sa.Text(), nullable=True))
    op.add_column(
        "users",
        sa.Column("is_personal_encrypted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )

    # Encryption metadata
    op.create_table(
        "encryption_keys",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("key_version", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.Column("rotated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("key_version"),
    )
    op.create_index("idx_encryption_keys_active", "encryption_keys", ["is_active"])

    # Audit logs
    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("action", sa.String(length=50), nullable=False),
        sa.Column("resource_type", sa.String(length=50), nullable=True),
        sa.Column("resource_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column("success", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("metadata_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_audit_logs_user_created", "audit_logs", ["user_id", "created_at"])
    op.create_index("idx_audit_logs_resource", "audit_logs", ["resource_type", "resource_id"])

    # User consent tracking
    op.create_table(
        "user_consents",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("consent_type", sa.String(length=50), nullable=False),
        sa.Column("version", sa.String(length=20), nullable=False),
        sa.Column("granted", sa.Boolean(), nullable=False),
        sa.Column("granted_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "consent_type", "version", name="uq_user_consents_user_type_version"),
    )
    op.create_index("idx_user_consents_user", "user_consents", ["user_id"])


def downgrade() -> None:
    op.drop_index("idx_user_consents_user", table_name="user_consents")
    op.drop_table("user_consents")

    op.drop_index("idx_audit_logs_resource", table_name="audit_logs")
    op.drop_index("idx_audit_logs_user_created", table_name="audit_logs")
    op.drop_table("audit_logs")

    op.drop_index("idx_encryption_keys_active", table_name="encryption_keys")
    op.drop_table("encryption_keys")

    op.drop_column("users", "is_personal_encrypted")
    op.drop_column("users", "full_name_encrypted")
    op.drop_column("users", "email_encrypted")

    op.drop_column("forum_post_comments", "is_encrypted")
    op.drop_column("forum_post_comments", "content_encrypted")
    op.drop_column("forum_posts", "is_encrypted")
    op.drop_column("forum_posts", "content_encrypted")

    op.drop_column("ai_chat_messages", "is_encrypted")
    op.drop_column("ai_chat_messages", "content_encrypted")

    op.drop_column("room_chat_messages", "is_encrypted")
    op.drop_column("room_chat_messages", "content_encrypted")

    op.drop_column("notes", "is_encrypted")
    op.drop_column("notes", "content_encrypted")
    op.drop_column("notes", "title_encrypted")

