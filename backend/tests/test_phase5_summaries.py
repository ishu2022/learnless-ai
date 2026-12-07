"""Tests for Phase 5: AI Summarization & Structured Notes."""

import json
import uuid

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.security import create_access_token
from app.integrations.llm import LLMNotConfiguredError, LLMResult
from app.integrations.transcripts import TranscriptData, TranscriptSegmentData
from app.integrations.youtube import PlaylistData, PlaylistVideo
from app.repositories.user_repository import create_user
from app.services import course_service, summary_service, transcript_service

COURSES_BASE = "/api/v1/courses"
URL = "https://www.youtube.com/playlist?list=PLphase5"


async def make_user(db_engine, email):
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        user = await create_user(session, email=email, password_hash="x", full_name="Test User")
        await session.commit()
        return {"Authorization": f"Bearer {create_access_token(user.id)}"}


@pytest.fixture
async def alice(db_engine, db_client):
    return await make_user(db_engine, "alice-p5@example.com")


@pytest.fixture
async def bob(db_engine, db_client):
    return await make_user(db_engine, "bob-p5@example.com")


async def setup_course_with_transcript(db_client, headers, monkeypatch):
    async def fake_pl(_pid):
        return PlaylistData(
            title="ML Course",
            thumbnail_url=None,
            videos=[
                PlaylistVideo(0, "vid1", "Linear Regression", None, 300),
                PlaylistVideo(1, "vid2", "Missing Transcript Video", None, 200),
            ],
        )

    async def fake_tx(vid: str):
        if vid == "vid1":
            return TranscriptData(
                language="en",
                is_auto_generated=False,
                full_text=(
                    "Linear regression models the relationship between features and a target. "
                    "Gradient descent minimizes mean squared error across training epochs. "
                    "Feature scaling improves gradient descent convergence speed."
                ),
                segments=[
                    TranscriptSegmentData(
                        "Linear regression models the relationship between features and a target.",
                        0.0,
                        4.0,
                    )
                ],
                word_count=26,
            )
        from app.integrations.transcripts import TranscriptNotAvailableError

        raise TranscriptNotAvailableError("No captions")

    monkeypatch.setattr(course_service, "fetch_playlist", fake_pl)
    monkeypatch.setattr(transcript_service, "fetch_transcript", fake_tx)

    created = await db_client.post(COURSES_BASE, json={"playlist_url": URL}, headers=headers)
    course = created.json()
    await db_client.post(f"{COURSES_BASE}/{course['id']}/transcripts/extract", headers=headers)
    return course


async def test_summary_endpoints_require_auth_and_ownership(db_client, alice, bob, monkeypatch):
    course = await setup_course_with_transcript(db_client, alice, monkeypatch)
    cid = course["id"]
    vid = course["videos"][0]["id"]

    assert (await db_client.get(f"{COURSES_BASE}/{cid}/summaries")).status_code == 401
    assert (await db_client.get(f"{COURSES_BASE}/{cid}/summaries", headers=bob)).status_code == 404
    assert (
        await db_client.post(f"{COURSES_BASE}/{cid}/summaries/generate", headers=bob)
    ).status_code == 404
    assert (
        await db_client.post(f"{COURSES_BASE}/{cid}/videos/{vid}/summary", headers=bob)
    ).status_code == 404
    assert (
        await db_client.get(f"{COURSES_BASE}/{uuid.uuid4()}/summaries", headers=alice)
    ).status_code == 404


async def test_cannot_summarize_video_without_transcript(db_client, alice, monkeypatch):
    course = await setup_course_with_transcript(db_client, alice, monkeypatch)
    cid = course["id"]
    no_tx_vid = course["videos"][1]["id"]

    res = await db_client.post(f"{COURSES_BASE}/{cid}/videos/{no_tx_vid}/summary", headers=alice)
    assert res.status_code == 422


async def test_demo_summary_generation_when_llm_unconfigured(db_client, alice, monkeypatch):
    course = await setup_course_with_transcript(db_client, alice, monkeypatch)
    cid = course["id"]

    async def no_llm(**_kwargs):
        raise LLMNotConfiguredError("No key")

    monkeypatch.setattr(summary_service, "generate_text", no_llm)

    res = await db_client.post(f"{COURSES_BASE}/{cid}/summaries/generate", headers=alice)
    assert res.status_code == 200
    body = res.json()
    assert body["generated_count"] == 1
    assert body["failed_count"] == 0
    summary = body["summaries"][0]
    assert summary["generation_mode"] == "demo"
    assert summary["model_name"] == "demo-extractive"
    assert "Demo" in summary["short_summary"]
    assert len(summary["key_points"]) >= 1
    assert "## Linear Regression" in summary["structured_notes"]


async def test_ai_summary_generation_and_regeneration(db_client, alice, monkeypatch):
    course = await setup_course_with_transcript(db_client, alice, monkeypatch)
    cid = course["id"]
    vid = course["videos"][0]["id"]

    calls = []

    async def fake_llm(**_kwargs):
        calls.append(1)
        version = len(calls)
        return LLMResult(
            text=json.dumps(
                {
                    "short_summary": f"Short AI summary v{version}.",
                    "detailed_summary": f"Detailed AI summary v{version} about linear regression.",
                    "key_points": ["Minimizes MSE", "Uses gradient descent"],
                    "concepts": [
                        {"term": "MSE", "definition": "Mean Squared Error loss function."}
                    ],
                    "structured_notes": f"## Notes v{version}\n- Minimizes MSE",
                }
            ),
            model_name="gpt-4o-mini",
            provider="openai",
        )

    monkeypatch.setattr(summary_service, "generate_text", fake_llm)

    first = await db_client.post(f"{COURSES_BASE}/{cid}/videos/{vid}/summary", headers=alice)
    assert first.status_code == 200
    assert first.json()["generation_mode"] == "ai"
    assert first.json()["short_summary"] == "Short AI summary v1."

    # Without force=true, returns cached summary without calling LLM again.
    cached = await db_client.post(
        f"{COURSES_BASE}/{cid}/videos/{vid}/summary", json={"force": False}, headers=alice
    )
    assert cached.status_code == 200
    assert cached.json()["short_summary"] == "Short AI summary v1."
    assert len(calls) == 1

    # With force=true, regenerates and persists updated summary.
    regen = await db_client.post(
        f"{COURSES_BASE}/{cid}/videos/{vid}/summary", json={"force": True}, headers=alice
    )
    assert regen.status_code == 200
    assert regen.json()["short_summary"] == "Short AI summary v2."
    assert len(calls) == 2


async def test_unusable_music_only_transcript_cannot_generate_fake_study_material(
    db_client, db_engine, alice, monkeypatch
):
    from app.repositories import transcript_repository as tx_repo

    async def fake_pl(_pid):
        return PlaylistData(
            title="Music Playlist",
            thumbnail_url=None,
            videos=[PlaylistVideo(0, "vid_music", "Intro Track", None, 60)],
        )

    monkeypatch.setattr(course_service, "fetch_playlist", fake_pl)
    course = (await db_client.post(COURSES_BASE, json={"playlist_url": URL}, headers=alice)).json()
    cid = course["id"]
    vid = course["videos"][0]["id"]

    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        await tx_repo.upsert_transcript(
            session,
            video_id=uuid.UUID(vid),
            language="en",
            is_auto_generated=True,
            full_text="[Music] [Applause] ♪ [Music]",
            segments=[{"text": "[Music]", "start": 0.0, "duration": 2.0}],
            word_count=4,
        )
        await session.commit()

    sum_res = await db_client.post(f"{COURSES_BASE}/{cid}/videos/{vid}/summary", headers=alice)
    assert sum_res.status_code == 422

    fc_res = await db_client.post(f"{COURSES_BASE}/{cid}/flashcards/generate", headers=alice)
    assert fc_res.status_code == 422

    qz_res = await db_client.post(f"{COURSES_BASE}/{cid}/quizzes/generate", headers=alice)
    assert qz_res.status_code == 422

    chat_res = await db_client.post(
        f"{COURSES_BASE}/{cid}/chat", json={"message": "What is taught here?"}, headers=alice
    )
    assert chat_res.status_code == 201
    assert chat_res.json()["assistant_message"]["answered_from_course"] is False
