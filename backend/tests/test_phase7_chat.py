"""Tests for Phase 7: Course-scoped AI Assistant & Chat History."""

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.security import create_access_token
from app.integrations.llm import LLMNotConfiguredError, LLMResult
from app.integrations.transcripts import TranscriptData, TranscriptSegmentData
from app.integrations.youtube import PlaylistData, PlaylistVideo
from app.repositories.user_repository import create_user
from app.services import chat_service, course_service, transcript_service

COURSES_BASE = "/api/v1/courses"
URL = "https://www.youtube.com/playlist?list=PLphase7"


async def make_user(db_engine, email):
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        user = await create_user(session, email=email, password_hash="x", full_name="Test User")
        await session.commit()
        return {"Authorization": f"Bearer {create_access_token(user.id)}"}


@pytest.fixture
async def alice(db_engine, db_client):
    return await make_user(db_engine, "alice-p7@example.com")


@pytest.fixture
async def bob(db_engine, db_client):
    return await make_user(db_engine, "bob-p7@example.com")


async def setup_course(db_client, headers, monkeypatch, with_transcript=True):
    async def fake_pl(_pid):
        return PlaylistData(
            title="Databases 101",
            thumbnail_url=None,
            videos=[
                PlaylistVideo(0, "vid_idx", "Database Indexing Explained", None, 400),
            ],
        )

    async def fake_tx(_vid: str):
        return TranscriptData(
            language="en",
            is_auto_generated=False,
            full_text=(
                "A B-tree index speeds up SELECT queries by keeping keys sorted in tree nodes. "
                "However, adding too many indexes slows down INSERT and UPDATE operations."
            ),
            segments=[
                TranscriptSegmentData(
                    "A B-tree index speeds up SELECT queries by keeping keys sorted.", 42.0, 5.0
                ),
                TranscriptSegmentData(
                    "Adding too many indexes slows down INSERT and UPDATE operations.", 47.0, 5.0
                ),
            ],
            word_count=27,
        )

    monkeypatch.setattr(course_service, "fetch_playlist", fake_pl)
    monkeypatch.setattr(transcript_service, "fetch_transcript", fake_tx)
    created = await db_client.post(COURSES_BASE, json={"playlist_url": URL}, headers=headers)
    course = created.json()
    if with_transcript:
        await db_client.post(f"{COURSES_BASE}/{course['id']}/transcripts/extract", headers=headers)
    return course


async def test_chat_requires_auth_and_ownership(db_client, alice, bob, monkeypatch):
    course = await setup_course(db_client, alice, monkeypatch)
    cid = course["id"]

    assert (await db_client.get(f"{COURSES_BASE}/{cid}/chat")).status_code == 401
    assert (await db_client.get(f"{COURSES_BASE}/{cid}/chat", headers=bob)).status_code == 404
    assert (
        await db_client.post(
            f"{COURSES_BASE}/{cid}/chat", json={"message": "What is an index?"}, headers=bob
        )
    ).status_code == 404
    assert (await db_client.delete(f"{COURSES_BASE}/{cid}/chat", headers=bob)).status_code == 404


async def test_chat_reports_when_course_has_no_transcripts(db_client, alice, monkeypatch):
    course = await setup_course(db_client, alice, monkeypatch, with_transcript=False)
    cid = course["id"]

    res = await db_client.post(
        f"{COURSES_BASE}/{cid}/chat", json={"message": "What is a B-tree?"}, headers=alice
    )
    assert res.status_code == 201
    assistant = res.json()["assistant_message"]
    assert assistant["answered_from_course"] is False
    assert assistant["sources"] == []
    assert "no extracted transcripts" in assistant["content"].lower()


async def test_chat_reports_when_answer_is_unavailable_in_course(db_client, alice, monkeypatch):
    course = await setup_course(db_client, alice, monkeypatch)
    cid = course["id"]

    res = await db_client.post(
        f"{COURSES_BASE}/{cid}/chat",
        json={"message": "How do quantum superconductors work in space?"},
        headers=alice,
    )
    assert res.status_code == 201
    assistant = res.json()["assistant_message"]
    assert assistant["answered_from_course"] is False
    assert assistant["sources"] == []
    assert "could not find information" in assistant["content"].lower()


async def test_chat_retrieves_source_video_saves_history_and_clears(
    db_client, alice, monkeypatch
):
    course = await setup_course(db_client, alice, monkeypatch)
    cid = course["id"]

    async def no_llm(**_kwargs):
        raise LLMNotConfiguredError("No key")

    monkeypatch.setattr(chat_service, "generate_text", no_llm)

    demo_res = await db_client.post(
        f"{COURSES_BASE}/{cid}/chat",
        json={"message": "How does a B-tree index help SELECT queries?"},
        headers=alice,
    )
    assert demo_res.status_code == 201
    demo_assistant = demo_res.json()["assistant_message"]
    assert demo_assistant["answered_from_course"] is True
    assert demo_assistant["generation_mode"] == "demo"
    assert len(demo_assistant["sources"]) == 1
    assert demo_assistant["sources"][0]["video_title"] == "Database Indexing Explained"
    assert demo_assistant["sources"][0]["start_seconds"] == 42.0

    # Now test with AI provider configured
    async def fake_llm(**_kwargs):
        return LLMResult(
            text="A B-tree index keeps keys sorted so SELECT queries run faster (Video 1).",
            model_name="gpt-4o-mini",
            provider="openai",
        )

    monkeypatch.setattr(chat_service, "generate_text", fake_llm)
    ai_res = await db_client.post(
        f"{COURSES_BASE}/{cid}/chat",
        json={"message": "What is the downside of too many indexes?"},
        headers=alice,
    )
    assert ai_res.status_code == 201
    assert ai_res.json()["assistant_message"]["generation_mode"] == "ai"

    # Chat history persisted (2 user + 2 assistant = 4 messages)
    history = (await db_client.get(f"{COURSES_BASE}/{cid}/chat", headers=alice)).json()
    assert len(history) == 4
    assert [m["role"] for m in history] == ["user", "assistant", "user", "assistant"]

    # Clear history
    del_res = await db_client.delete(f"{COURSES_BASE}/{cid}/chat", headers=alice)
    assert del_res.status_code == 204
    assert (await db_client.get(f"{COURSES_BASE}/{cid}/chat", headers=alice)).json() == []
