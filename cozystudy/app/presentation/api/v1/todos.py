"""
Todos API routes (v1).
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from cozystudy.app.infrastructure.database.base import get_session
from cozystudy.app.infrastructure.database.repositories.todo_repository import TodoRepository
from cozystudy.app.infrastructure.database.models.user import UserModel
from cozystudy.app.infrastructure.security.input_sanitizer import InputSanitizer
from cozystudy.app.presentation.middleware.auth_middleware import get_current_user
from cozystudy.app.presentation.schemas.todo import (
    TodoCreateRequest,
    TodoPublic,
    TodosListResponse,
    TodoUpdateRequest,
)
from cozystudy.app.shared.exceptions import NotFoundError, ValidationError


router = APIRouter(prefix="/todos", tags=["todos"])


@router.get("", response_model=TodosListResponse)
async def list_todos(
    room_id: UUID | None = None,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> TodosListResponse:
    """List current user's todos."""
    repo = TodoRepository(session)
    todos = await repo.list_by_user(current_user.id, room_id=room_id, limit=50, offset=0)
    return TodosListResponse(items=[TodoPublic.model_validate(t) for t in todos])


@router.post("", response_model=TodoPublic)
async def create_todo(
    req: TodoCreateRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> TodoPublic:
    """Create a todo."""
    repo = TodoRepository(session)
    todo = await repo.create(
        user_id=current_user.id,
        title=InputSanitizer.sanitize_markdown(req.title),
        description=InputSanitizer.sanitize_markdown(req.description) if req.description else None,
        room_id=req.room_id,
        priority=req.priority,
    )
    await session.commit()
    return TodoPublic.model_validate(todo)


@router.patch("/{todo_id}", response_model=TodoPublic)
async def update_todo(
    todo_id: UUID,
    req: TodoUpdateRequest,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> TodoPublic:
    """Update editable todo fields."""
    repo = TodoRepository(session)
    todo = await repo.get_by_id(todo_id)
    if todo is None or todo.user_id != current_user.id:
        raise NotFoundError(code="todo_not_found", message="Todo not found.", http_status=404)
    if req.title is None and req.description is None and req.priority is None:
        raise ValidationError(
            code="no_update_fields",
            message="Provide at least one field to update.",
            http_status=400,
        )
    await repo.update(
        todo,
        title=InputSanitizer.sanitize_markdown(req.title) if req.title is not None else None,
        description=InputSanitizer.sanitize_markdown(req.description) if req.description is not None else None,
        priority=req.priority,
    )
    await session.commit()
    await session.refresh(todo)
    return TodoPublic.model_validate(todo)


@router.patch("/{todo_id}/toggle", response_model=TodoPublic)
async def toggle_todo(
    todo_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> TodoPublic:
    """Toggle todo completion."""
    repo = TodoRepository(session)
    todo = await repo.get_by_id(todo_id)
    if todo is None or todo.user_id != current_user.id:
        raise NotFoundError(code="todo_not_found", message="Todo not found.", http_status=404)
    await repo.toggle_complete(todo)
    await session.commit()
    await session.refresh(todo)
    return TodoPublic.model_validate(todo)


@router.delete("/{todo_id}")
async def delete_todo(
    todo_id: UUID,
    session: AsyncSession = Depends(get_session),
    current_user: UserModel = Depends(get_current_user),
) -> dict[str, str]:
    """Delete a todo."""
    repo = TodoRepository(session)
    todo = await repo.get_by_id(todo_id)
    if todo is None or todo.user_id != current_user.id:
        raise NotFoundError(code="todo_not_found", message="Todo not found.", http_status=404)
    await repo.delete(todo)
    await session.commit()
    return {"status": "ok"}
