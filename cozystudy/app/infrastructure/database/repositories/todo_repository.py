"""
Todo repository.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.models.todo import TodoModel


class TodoRepository:
    """Repository for todo persistence."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, todo_id: uuid.UUID) -> TodoModel | None:
        """Fetch a todo by id."""
        res = await self._session.execute(select(TodoModel).where(TodoModel.id == todo_id))
        return res.scalar_one_or_none()

    async def list_by_user(
        self,
        user_id: uuid.UUID,
        room_id: uuid.UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[TodoModel]:
        """List todos for a user, optionally filtered by room."""
        stmt = (
            select(TodoModel)
            .where(TodoModel.user_id == user_id)
            .order_by(TodoModel.is_completed.asc(), TodoModel.updated_at.desc())
        )
        if room_id is not None:
            stmt = stmt.where((TodoModel.room_id == room_id) | (TodoModel.room_id.is_(None)))
        stmt = stmt.limit(limit).offset(offset)
        res = await self._session.execute(stmt)
        return list(res.scalars().all())

    async def create(
        self,
        user_id: uuid.UUID,
        title: str,
        description: str | None = None,
        room_id: uuid.UUID | None = None,
        priority: int = 0,
        due_date: datetime | None = None,
    ) -> TodoModel:
        """Create a todo."""
        todo = TodoModel(
            user_id=user_id,
            room_id=room_id,
            title=title,
            description=description,
            is_completed=False,
            priority=priority,
            due_date=due_date,
        )
        self._session.add(todo)
        await self._session.flush()
        return todo

    async def toggle_complete(self, todo: TodoModel) -> TodoModel:
        """Toggle todo completion."""
        todo.is_completed = not todo.is_completed
        todo.completed_at = datetime.utcnow() if todo.is_completed else None
        await self._session.flush()
        return todo

    async def update(
        self,
        todo: TodoModel,
        *,
        title: str | None = None,
        description: str | None = None,
        priority: int | None = None,
    ) -> TodoModel:
        """Update editable todo fields."""
        if title is not None:
            todo.title = title
        if description is not None:
            todo.description = description
        if priority is not None:
            todo.priority = priority
        todo.updated_at = datetime.utcnow()
        await self._session.flush()
        return todo

    async def delete(self, todo: TodoModel) -> None:
        """Delete a todo."""
        await self._session.delete(todo)
        await self._session.flush()
