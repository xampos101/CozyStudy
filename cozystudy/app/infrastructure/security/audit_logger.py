"""
Audit logging service for security/compliance events.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.auth import AuditLogModel


@dataclass(slots=True)
class AuditLogger:
    """Persist audit events in the database."""

    session: AsyncSession

    async def log_data_access(
        self,
        *,
        user_id: uuid.UUID | None,
        action: str,
        resource_type: str,
        resource_id: uuid.UUID | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
        success: bool = True,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        """Log read/update/delete/export operations for user data."""
        row = AuditLogModel(
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            ip_address=ip_address,
            user_agent=user_agent,
            success=success,
            metadata_json=metadata,
        )
        self.session.add(row)
        await self.session.flush()

    async def log_auth_event(
        self,
        *,
        user_id: uuid.UUID | None,
        event: str,
        ip_address: str | None,
        user_agent: str | None,
        success: bool,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        """Log authentication-related events."""
        await self.log_data_access(
            user_id=user_id,
            action=event,
            resource_type="auth",
            resource_id=None,
            ip_address=ip_address,
            user_agent=user_agent,
            success=success,
            metadata=metadata,
        )

