"""
Pomodoro sessions repository (record completion + streak stats).
"""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.todo import PomodoroSessionModel


class PomodoroRepository:
    """Repository for completed pomodoro sessions and streak calculations."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def record_completed_pomodoro(
        self,
        *,
        user_id: uuid.UUID,
        room_id: uuid.UUID | None,
        started_at: datetime,
        duration_minutes: int,
    ) -> PomodoroSessionModel:
        """
        Record a completed pomodoro work session (idempotent by started_at proximity).
        """
        started_utc = started_at if started_at.tzinfo is not None else started_at.replace(tzinfo=UTC)
        started_utc = started_utc.astimezone(UTC)
        now = datetime.now(UTC)
        lower = started_utc - timedelta(seconds=2)
        upper = started_utc + timedelta(seconds=2)

        stmt = (
            select(PomodoroSessionModel)
            .where(
                PomodoroSessionModel.user_id == user_id,
                PomodoroSessionModel.session_type == "pomodoro",
                PomodoroSessionModel.started_at >= lower,
                PomodoroSessionModel.started_at <= upper,
            )
            .order_by(PomodoroSessionModel.started_at.desc())
            .limit(1)
        )
        if room_id is None:
            stmt = stmt.where(PomodoroSessionModel.room_id.is_(None))
        else:
            stmt = stmt.where(PomodoroSessionModel.room_id == room_id)
        existing = (await self._session.execute(stmt)).scalar_one_or_none()
        if existing is not None:
            existing.duration_minutes = max(1, min(180, int(duration_minutes)))
            existing.completed_at = now
            existing.is_completed = True
            await self._session.flush()
            return existing

        row = PomodoroSessionModel(
            user_id=user_id,
            room_id=room_id,
            duration_minutes=max(1, min(180, int(duration_minutes))),
            session_type="pomodoro",
            started_at=started_utc,
            completed_at=now,
            is_completed=True,
        )
        self._session.add(row)
        await self._session.flush()
        return row

    async def get_completion_days(self, *, user_id: uuid.UUID) -> list[date]:
        """
        Return unique completion dates (UTC) for completed pomodoro sessions, descending.
        """
        stmt = (
            select(PomodoroSessionModel.completed_at)
            .where(
                PomodoroSessionModel.user_id == user_id,
                PomodoroSessionModel.session_type == "pomodoro",
                PomodoroSessionModel.is_completed.is_(True),
                PomodoroSessionModel.completed_at.is_not(None),
            )
            .order_by(PomodoroSessionModel.completed_at.desc())
        )
        res = await self._session.execute(stmt)
        values = [v for v in res.scalars().all() if v is not None]
        unique_days = {x.astimezone(UTC).date() for x in values}
        return sorted(unique_days, reverse=True)

    async def count_total_completed(self, *, user_id: uuid.UUID) -> int:
        """Count total completed pomodoro sessions for a user."""
        stmt = select(func.count(PomodoroSessionModel.id)).where(
            PomodoroSessionModel.user_id == user_id,
            PomodoroSessionModel.session_type == "pomodoro",
            PomodoroSessionModel.is_completed.is_(True),
            PomodoroSessionModel.completed_at.is_not(None),
        )
        total = (await self._session.execute(stmt)).scalar_one()
        return int(total or 0)

    @staticmethod
    def compute_current_streak(completion_days: list[date], *, today: date | None = None) -> int:
        """
        Compute the current streak from completion dates.

        If user has no completion today, we anchor on yesterday so streak does not
        reset at midnight before today's first session.
        """
        if not completion_days:
            return 0
        days_set = set(completion_days)
        today_val = today or datetime.now(UTC).date()
        if today_val in days_set:
            anchor = today_val
        elif (today_val - timedelta(days=1)) in days_set:
            anchor = today_val - timedelta(days=1)
        else:
            return 0

        streak = 0
        cursor = anchor
        while cursor in days_set:
            streak += 1
            cursor -= timedelta(days=1)
        return streak

    @staticmethod
    def compute_longest_streak(completion_days: list[date]) -> int:
        """Compute longest streak from completion dates."""
        if not completion_days:
            return 0
        days = sorted(set(completion_days))
        longest = 1
        run = 1
        for i in range(1, len(days)):
            if days[i] == days[i - 1] + timedelta(days=1):
                run += 1
            else:
                longest = max(longest, run)
                run = 1
        return max(longest, run)
