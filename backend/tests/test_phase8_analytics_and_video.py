"""Tests for Phases 7-8: Single-video workflow, progress, flashcard reviews, notes, & analytics."""

import json
import uuid

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.security import create_access_token, hash_password
from app.integrations.llm import LLMResult
from app.integrations.transcripts import TranscriptData, TranscriptSegmentData
from app.integrations.youtube import PlaylistData, PlaylistVideo
from app.repositories.user_repository import create_user
from app.services import (
    chat_service,
    course_service,
    study_service,
    summary_service,
    transcript_service,
)

COURSES_BASE = "/api/v1/courses"


async def make_user(db_engine, email, password="Password123!"):
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        user = await create_user(
            session,
            email=email,
            password_hash=hash_password(password),
            full_name="Student User",
        )
        await session.commit()
        return {"Authorization": f"Bearer {create_access_token(user.id)}"}


@pytest.fixture
async def alice(db_engine, db_client):
    return await make_user(db_engine, "alice-p8@example.com")


@pytest.fixture
async def bob(db_engine, db_client):
    return await make_user(db_engine, "bob-p8@example.com")


async def test_single_video_import_and_add_to_course_and_isolation(
    db_client, alice, bob, monkeypatch
):
    async def fake_single(video_id: str):
        return PlaylistVideo(
            position=0,
            youtube_video_id=video_id,
            title="Transformers Explained",
            thumbnail_url="https://img.example/v.jpg",
            duration_seconds=600,
        )

    monkeypatch.setattr(course_service, "fetch_single_video", fake_single)

    # Preview
    prev = await db_client.post(
        f"{COURSES_BASE}/preview-youtube",
        json={"url": "https://youtu.be/dQw4w9WgXcQ"},
        headers=alice,
    )
    assert prev.status_code == 200
    assert prev.json()["kind"] == "video"
    assert prev.json()["title"] == "Transformers Explained"

    # Import single video
    imp = await db_client.post(
        f"{COURSES_BASE}/import-video",
        json={"video_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"},
        headers=alice,
    )
    assert imp.status_code == 201
    course = imp.json()
    assert course["total_videos"] == 1
    assert course["videos"][0]["youtube_video_id"] == "dQw4w9WgXcQ"

    # Duplicate single-video import -> 409
    dup = await db_client.post(
        f"{COURSES_BASE}/import-video",
        json={"video_url": "https://youtu.be/dQw4w9WgXcQ"},
        headers=alice,
    )
    assert dup.status_code == 409

    # Invalid URL -> 422
    bad = await db_client.post(
        f"{COURSES_BASE}/import-video",
        json={"video_url": "https://example.com/not-youtube"},
        headers=alice,
    )
    assert bad.status_code == 422

    # Add second video to existing course
    async def fake_second(video_id: str):
        return PlaylistVideo(0, video_id, "Attention Math", None, 480)

    monkeypatch.setattr(course_service, "fetch_single_video", fake_second)
    added = await db_client.post(
        f"{COURSES_BASE}/{course['id']}/videos",
        json={"video_url": "https://www.youtube.com/watch?v=abcdefghijk"},
        headers=alice,
    )
    assert added.status_code == 201
    assert added.json()["position"] == 1

    # Bob cannot add video to Alice's course -> 404
    assert (
        await db_client.post(
            f"{COURSES_BASE}/{course['id']}/videos",
            json={"video_url": "https://www.youtube.com/watch?v=12345678901"},
            headers=bob,
        )
    ).status_code == 404


async def test_complete_learning_workflow_progress_flashcard_notes_and_analytics(
    db_client, alice, bob, monkeypatch
):
    async def fake_pl(_pid: str):
        return PlaylistData(
            title="Deep Learning Track",
            thumbnail_url=None,
            videos=[
                PlaylistVideo(0, "vid_dl1", "Backprop Basics", None, 600),
                PlaylistVideo(1, "vid_dl2", "Optimization", None, 300),
            ],
        )

    async def fake_tx(vid: str, **_kwargs):
        return TranscriptData(
            language="en",
            is_auto_generated=False,
            full_text=(
                "Backpropagation uses the chain rule of calculus to compute weight gradients "
                "across every layer of a neural network efficiently."
            ),
            segments=[
                TranscriptSegmentData(
                    "Backpropagation uses the chain rule of calculus.", 12.0, 4.0
                )
            ],
            word_count=19,
        )

    async def fake_llm(**_kwargs):
        prompt = _kwargs.get("user_prompt", "")
        if "flashcards" in prompt.lower():
            return LLMResult(
                text=json.dumps(
                    {
                        "flashcards": [
                            {
                                "video_number": 1,
                                "topic": "Backprop",
                                "question": "What calculus rule powers backpropagation?",
                                "answer": "The chain rule.",
                            }
                        ]
                    }
                ),
                model_name="gpt-4o-mini",
                provider="openai",
            )
        if "multiple-choice" in prompt.lower():
            return LLMResult(
                text=json.dumps(
                    {
                        "questions": [
                            {
                                "video_number": 1,
                                "question": "Which rule is used by backpropagation?",
                                "options": ["Chain rule", "Bayes rule", "L'Hopital", "Simpson"],
                                "correct_option_index": 0,
                                "explanation": "Backpropagation applies the chain rule.",
                            }
                        ]
                    }
                ),
                model_name="gpt-4o-mini",
                provider="openai",
            )
        return LLMResult(
            text=json.dumps(
                {
                    "short_summary": "Backpropagation applies the chain rule.",
                    "detailed_summary": "Detailed explanation of chain rule in neural networks.",
                    "key_points": ["Chain rule computes gradients"],
                    "concepts": [{"term": "Chain rule", "definition": "Derivative composition"}],
                    "structured_notes": "## Backpropagation\n- Uses the chain rule.",
                }
            ),
            model_name="gpt-4o-mini",
            provider="openai",
        )

    monkeypatch.setattr(course_service, "fetch_playlist", fake_pl)
    monkeypatch.setattr(transcript_service, "fetch_transcript", fake_tx)
    monkeypatch.setattr(summary_service, "generate_text", fake_llm)
    monkeypatch.setattr(study_service, "generate_text", fake_llm)

    course = (
        await db_client.post(
            COURSES_BASE,
            json={"playlist_url": "https://www.youtube.com/playlist?list=PLdl1"},
            headers=alice,
        )
    ).json()
    cid = course["id"]
    vid0 = course["videos"][0]["id"]
    vid1 = course["videos"][1]["id"]

    # Manual transcript on vid1 + extract on vid0
    man = await db_client.put(
        f"{COURSES_BASE}/{cid}/videos/{vid1}/transcript",
        json={
            "full_text": (
                "Adam optimizer combines momentum and RMSProp adaptive learning rates "
                "for faster convergence in neural network training."
            ),
            "language": "en",
        },
        headers=alice,
    )
    assert man.status_code == 200
    assert man.json()["video"]["status"] == "ready"

    ext = await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract", headers=alice)
    assert ext.status_code == 200
    assert ext.json()["ready_count"] == 2

    # Generate summary for vid0, then edit note
    s0 = await db_client.post(f"{COURSES_BASE}/{cid}/videos/{vid0}/summary", headers=alice)
    assert s0.status_code == 200
    edited = await db_client.patch(
        f"{COURSES_BASE}/{cid}/videos/{vid0}/summary",
        json={"structured_notes": "## Custom Note\n- Saved by student."},
        headers=alice,
    )
    assert edited.status_code == 200
    assert "Custom Note" in edited.json()["structured_notes"]

    # Notes library returns Alice's notes and hides them from Bob
    notes_alice = (await db_client.get("/api/v1/notes", headers=alice)).json()
    notes_bob = (await db_client.get("/api/v1/notes", headers=bob)).json()
    assert len(notes_alice) == 1
    assert notes_alice[0]["course_title"] == "Deep Learning Track"
    assert notes_bob == []

    # Generate & review flashcard
    cards = (
        await db_client.post(
            f"{COURSES_BASE}/{cid}/flashcards/generate", json={"count": 3}, headers=alice
        )
    ).json()
    card_id = cards[0]["id"]
    rev = await db_client.patch(
        f"{COURSES_BASE}/{cid}/flashcards/{card_id}/review",
        json={"confidence": "known"},
        headers=alice,
    )
    assert rev.status_code == 200
    assert rev.json()["confidence"] == "known"
    assert rev.json()["review_count"] == 1

    # Generate & complete quiz
    quiz = (
        await db_client.post(
            f"{COURSES_BASE}/{cid}/quizzes/generate", json={"num_questions": 3}, headers=alice
        )
    ).json()
    qid = quiz["questions"][0]["id"]
    att = await db_client.post(
        f"{COURSES_BASE}/{cid}/quizzes/{quiz['id']}/attempts",
        json={"answers": [{"question_id": qid, "selected_index": 0}]},
        headers=alice,
    )
    assert att.status_code == 201
    assert att.json()["percentage"] == 100.0

    # Mark vid0 completed
    prog = await db_client.patch(
        f"{COURSES_BASE}/{cid}/videos/{vid0}/progress",
        json={"is_completed": True},
        headers=alice,
    )
    assert prog.status_code == 200
    assert prog.json()["is_completed"] is True
    assert prog.json()["completed_at"] is not None

    # Analytics overview reflects real PostgreSQL values for Alice, 0 for Bob
    analytics_alice = (await db_client.get("/api/v1/analytics/overview", headers=alice)).json()
    assert analytics_alice["total_courses"] == 1
    assert analytics_alice["total_videos"] == 2
    assert analytics_alice["completed_videos"] == 1
    assert analytics_alice["overall_completion_percentage"] == 50.0
    assert analytics_alice["videos_summarized"] == 1
    assert analytics_alice["flashcards_known"] == 1
    assert analytics_alice["flashcards_reviewed"] == 1
    assert analytics_alice["total_quiz_attempts"] == 1
    assert analytics_alice["average_quiz_score"] == 100.0
    assert analytics_alice["estimated_time_saved_minutes"] >= 9
    assert analytics_alice["learning_streak_days"] >= 1
    assert len(analytics_alice["recent_activity"]) >= 4

    analytics_bob = (await db_client.get("/api/v1/analytics/overview", headers=bob)).json()
    assert analytics_bob["total_courses"] == 0
    assert analytics_bob["completed_videos"] == 0


async def test_phase7_multilingual_and_broad_query_retrieval(
    db_client, db_engine, alice, monkeypatch
):
    from app.repositories import transcript_repository as tx_repo

    async def fake_pl(_pid: str):
        return PlaylistData(
            title="Hindi CS Course",
            thumbnail_url=None,
            videos=[PlaylistVideo(0, "vid_hi", "मेमोरी और सीपीयू", None, 300)],
        )

    monkeypatch.setattr(course_service, "fetch_playlist", fake_pl)
    course = (
        await db_client.post(
            COURSES_BASE,
            json={"playlist_url": "https://www.youtube.com/playlist?list=PLhi1"},
            headers=alice,
        )
    ).json()
    cid = course["id"]
    vid = course["videos"][0]["id"]

    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        await tx_repo.upsert_transcript(
            session,
            video_id=uuid.UUID(vid),
            language="hi",
            is_auto_generated=True,
            full_text=(
                "इस वीडियो में हम माइक्रोप्रोसेसर रजिस्टर और मेमोरी एड्रेसिंग के बारे में विस्तार से समझेंगे। "
                "रजिस्टर सीपीयू के अंदर बहुत तेज़ मेमोरी होती है।"
            ),
            segments=[
                {
                    "text": "इस वीडियो में हम माइक्रोप्रोसेसर रजिस्टर और मेमोरी एड्रेसिंग समझेंगे।",
                    "start": 10.0,
                    "duration": 5.0,
                }
            ],
            word_count=24,
        )
        await session.commit()

    async def fake_chat_llm(**_kwargs):
        return LLMResult(
            text="Registers are fast internal memory inside the CPU (Video 1).",
            model_name="gpt-4o-mini",
            provider="openai",
        )

    monkeypatch.setattr(chat_service, "generate_text", fake_chat_llm)
    monkeypatch.setattr(chat_service, "is_llm_configured", lambda: True)

    # English question on Hindi transcript retrieves Hindi passage via cross-lingual fallback
    res = await db_client.post(
        f"{COURSES_BASE}/{cid}/chat",
        json={"message": "What are registers in the CPU?"},
        headers=alice,
    )
    assert res.status_code == 201
    msg = res.json()["assistant_message"]
    assert msg["answered_from_course"] is True
    assert len(msg["sources"]) == 1
    assert msg["sources"][0]["video_title"] == "मेमोरी और सीपीयू"


async def test_profile_update_and_password_change(db_client, alice):
    upd = await db_client.patch(
        "/api/v1/auth/me",
        json={"full_name": "Updated Student"},
        headers=alice,
    )
    assert upd.status_code == 200
    assert upd.json()["full_name"] == "Updated Student"

    bad_pw = await db_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongPassword!", "new_password": "NewPassword123!"},
        headers=alice,
    )
    assert bad_pw.status_code == 400

    ok_pw = await db_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "Password123!", "new_password": "NewPassword123!"},
        headers=alice,
    )
    assert ok_pw.status_code == 204


async def test_manual_notes_crud_and_rename_stats(db_client, alice, bob, monkeypatch):
    async def fake_single(video_id: str):
        return PlaylistVideo(0, video_id, "Cache Coherence", None, 420)

    monkeypatch.setattr(course_service, "fetch_single_video", fake_single)
    course = (
        await db_client.post(
            f"{COURSES_BASE}/import-video",
            json={"video_url": "https://youtu.be/cache123456"},
            headers=alice,
        )
    ).json()
    cid = course["id"]
    vid = course["videos"][0]["id"]

    # Create manual note without transcript/AI summary
    created = await db_client.patch(
        f"{COURSES_BASE}/{cid}/videos/{vid}/summary",
        json={
            "short_summary": "MESI cache coherence states overview",
            "structured_notes": "## MESI Protocol\n- Modified\n- Exclusive\n- Shared\n- Invalid",
        },
        headers=alice,
    )
    assert created.status_code == 200
    assert created.json()["generation_mode"] == "manual"

    # Listed in /api/v1/notes
    notes = (await db_client.get("/api/v1/notes", headers=alice)).json()
    assert any(n["video_id"] == vid for n in notes)

    # Rename preserves stats
    renamed = await db_client.patch(
        f"{COURSES_BASE}/{cid}",
        json={"title": "Computer Architecture: Cache"},
        headers=alice,
    )
    assert renamed.status_code == 200
    assert renamed.json()["total_videos"] == 1
    assert renamed.json()["summarized_videos"] == 1

    # Bob cannot delete Alice's note -> 404
    assert (
        await db_client.delete(
            f"{COURSES_BASE}/{cid}/videos/{vid}/summary",
            headers=bob,
        )
    ).status_code == 404

    # Alice deletes note -> 204 and removed from /api/v1/notes
    assert (
        await db_client.delete(
            f"{COURSES_BASE}/{cid}/videos/{vid}/summary",
            headers=alice,
        )
    ).status_code == 204
    notes_after = (await db_client.get("/api/v1/notes", headers=alice)).json()
    assert not any(n["video_id"] == vid for n in notes_after)


async def test_gemini_fallback_on_404_and_503(monkeypatch):
    import httpx

    from app.integrations import llm

    class FakeSettings:
        llm_provider = "gemini"
        openai_api_key = ""
        openai_base_url = "https://api.openai.com/v1"
        openai_model = "gpt-4o-mini"
        gemini_api_key = "fake-test-key"
        gemini_model = "gemini-2.0-flash"

    monkeypatch.setattr(llm, "get_settings", lambda: FakeSettings())
    called_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        called_urls.append(request.url.path)
        if "gemini-2.0-flash:" in request.url.path:
            return httpx.Response(404, json={"error": {"message": "not found"}})
        if "gemini-3.5-flash:" in request.url.path:
            return httpx.Response(503, json={"error": {"message": "overloaded"}})
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": "Fallback worked"}]}}]},
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        res = await llm.generate_text(
            system_prompt="sys",
            user_prompt="usr",
            client=client,
        )

    assert res.text == "Fallback worked"
    assert res.model_name == "gemini-3-flash-preview"
    assert len(called_urls) == 3
