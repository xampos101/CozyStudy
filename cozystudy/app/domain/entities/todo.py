"""
Todo and planning domain entities.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID


@dataclass(slots=True)
class TodoItem:
    """
    Represents a single todo entry (called todo_lists in DB schema).

    Args:
        id: Todo UUID.
        user_id: Owner user UUID.
        room_id: Optional room UUID (shared context).
        title: Title.
        description: Optional description.
        is_completed: Completed flag.
        priority: 0=low, 1=medium, 2=high.
        due_date: Optional due timestamp.
        created_at: Creation timestamp.
        updated_at: Update timestamp.
        completed_at: Completion timestamp.
    """

    id: UUID
    user_id: UUID
    room_id: UUID | None
    title: str
    description: str | None = None
    is_completed: bool = False
    priority: int = 0
    due_date: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    completed_at: datetime | None = None

    def mark_completed(self, completed_at: datetime) -> None:
        """
        Mark this todo as completed.

        Args:
            completed_at: Completion timestamp.

        Returns:
            None
        """

        self.is_completed = True
        self.completed_at = completed_at


@dataclass(slots=True)
class PlanList:
    """
    Represents a plan list (high-level plan).

    Args:
        id: Plan UUID.
        user_id: Owner user UUID.
        room_id: Optional room UUID (shared context).
        title: Title.
        description: Optional description.
        start_date: Optional start.
        end_date: Optional end.
        progress_percentage: 0..100.
        created_at: Creation timestamp.
        updated_at: Update timestamp.
    """

    id: UUID
    user_id: UUID
    room_id: UUID | None
    title: str
    description: str | None = None
    start_date: datetime | None = None
    end_date: datetime | None = None
    progress_percentage: int = 0
    created_at: datetime | None = None
    updated_at: datetime | None = None


@dataclass(slots=True)
class PlanItem:
    """
    Represents an item inside a plan list.

    Args:
        id: Plan item UUID.
        plan_list_id: Parent plan UUID.
        title: Title.
        description: Optional description.
        is_completed: Completed flag.
        order_index: Ordering index.
        created_at: Creation timestamp.
        updated_at: Update timestamp.
    """

    id: UUID
    plan_list_id: UUID
    title: str
    description: str | None = None
    is_completed: bool = False
    order_index: int = 0
    created_at: datetime | None = None
    updated_at: datetime | None = None

