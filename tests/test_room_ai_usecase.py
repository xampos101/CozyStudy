from __future__ import annotations

import uuid
from dataclasses import dataclass
import asyncio

import pytest

from cozystudy.app.application.use_cases.ai import chat_with_room_knowledge as usecase


class FakeSession:
    async def commit(self) -> None:
        await asyncio.sleep(0)
        return None


@dataclass
class FakeChatSession:
    id: uuid.UUID
    user_id: uuid.UUID
    scope: str
    room_id: uuid.UUID | None = None


class FakeAIRepoNoSources:
    def __init__(self, _session) -> None:
        self.session = _session
        self.created = FakeChatSession(id=uuid.uuid4(), user_id=uuid.uuid4(), scope="shared")
        self.messages: list[tuple[str, str]] = []

    async def create_session(self, **kwargs):
        await asyncio.sleep(0)
        self.created = FakeChatSession(
            id=uuid.uuid4(),
            user_id=kwargs["user_id"],
            scope=kwargs.get("scope", "personal"),
            room_id=kwargs.get("room_id"),
        )
        return self.created

    async def get_room_session(self, *_args, **_kwargs):
        await asyncio.sleep(0)
        return self.created

    async def add_message(self, *, session_id, role, content, tokens_used, citations_json=None):
        await asyncio.sleep(0)
        self.messages.append((role, content))
        return None


class FakeKnowledgeRepoNoSources:
    def __init__(self, _session) -> None:
        self.session = _session

    async def list_chunks_with_source(self, _room_id):
        await asyncio.sleep(0)
        return []


class FakeAIRepoForbiddenPersonal(FakeAIRepoNoSources):
    async def get_room_session(self, *_args, **_kwargs):
        await asyncio.sleep(0)
        # different user on personal scope
        return FakeChatSession(id=uuid.uuid4(), user_id=uuid.uuid4(), scope="personal", room_id=uuid.uuid4())


@pytest.mark.asyncio
async def test_room_ai_hallucination_guard_when_no_sources(monkeypatch) -> None:
    monkeypatch.setattr(usecase, "AIChatRepository", FakeAIRepoNoSources)
    monkeypatch.setattr(usecase, "RoomKnowledgeRepository", FakeKnowledgeRepoNoSources)

    thread_id, answer, citations = await usecase.chat_with_room_knowledge(
        FakeSession(),
        user_id=uuid.uuid4(),
        room_id=uuid.uuid4(),
        prompt="τι είναι η βαρύτητα;",
        scope="shared",
        chat_session_id=None,
    )

    assert isinstance(thread_id, uuid.UUID)
    assert "Δεν βρέθηκε" in answer
    assert citations == []


@pytest.mark.asyncio
async def test_room_ai_personal_thread_forbidden(monkeypatch) -> None:
    monkeypatch.setattr(usecase, "AIChatRepository", FakeAIRepoForbiddenPersonal)
    monkeypatch.setattr(usecase, "RoomKnowledgeRepository", FakeKnowledgeRepoNoSources)

    with pytest.raises(ValueError):
        await usecase.chat_with_room_knowledge(
            FakeSession(),
            user_id=uuid.uuid4(),
            room_id=uuid.uuid4(),
            prompt="test",
            scope="personal",
            chat_session_id=uuid.uuid4(),
        )

