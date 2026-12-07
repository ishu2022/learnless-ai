"""Tests for Phase 6: Flashcards, Multiple-Choice Quizzes, and Attempts."""

import json

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.security import create_access_token
from app.integrations.llm import LLMNotConfiguredError, LLMResult
from app.integrations.transcripts import TranscriptData, TranscriptSegmentData
from app.integrations.youtube import PlaylistData, PlaylistVideo
from app.repositories.user_repository import create_user
from app.services import course_service, study_service, summary_service, transcript_service

COURSES_BASE = "/api/v1/courses"
URL = "https://www.youtube.com/playlist?list=PLphase6"


async def make_user(db_engine, email):
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        user = await create_user(session, email=email, password_hash="x", full_name="Test User")
        await session.commit()
        return {"Authorization": f"Bearer {create_access_token(user.id)}"}


@pytest.fixture
async def alice(db_engine, db_client):
    return await make_user(db_engine, "alice-p6@example.com")


@pytest.fixture
async def bob(db_engine, db_client):
    return await make_user(db_engine, "bob-p6@example.com")


async def setup_course(db_client, headers, monkeypatch, with_transcript=True):
    async def fake_pl(_pid):
        return PlaylistData(
            title="Python Basics",
            thumbnail_url=None,
            videos=[PlaylistVideo(0, "vid1", "Lists and Dictionaries", None, 240)],
        )

    async def fake_tx(_vid: str):
        return TranscriptData(
            language="en",
            is_auto_generated=False,
            full_text=(
                "A Python list is an ordered mutable collection created with square brackets. "
                "A Python dictionary maps unique keys to values in constant average lookup time. "
                "Tuples are ordered immutable sequences created with parentheses."
            ),
            segments=[
                TranscriptSegmentData(
                    "A Python list is an ordered mutable collection.", 0.0, 3.0
                )
            ],
            word_count=31,
        )

    monkeypatch.setattr(course_service, "fetch_playlist", fake_pl)
    monkeypatch.setattr(transcript_service, "fetch_transcript", fake_tx)
    created = await db_client.post(COURSES_BASE, json={"playlist_url": URL}, headers=headers)
    course = created.json()
    if with_transcript:
        await db_client.post(f"{COURSES_BASE}/{course['id']}/transcripts/extract", headers=headers)
    return course


async def test_flashcards_and_quiz_require_course_content(db_client, alice, monkeypatch):
    course = await setup_course(db_client, alice, monkeypatch, with_transcript=False)
    cid = course["id"]

    fc_res = await db_client.post(f"{COURSES_BASE}/{cid}/flashcards/generate", headers=alice)
    qz_res = await db_client.post(f"{COURSES_BASE}/{cid}/quizzes/generate", headers=alice)
    assert fc_res.status_code == 422
    assert qz_res.status_code == 422


async def test_generate_flashcards_in_ai_and_demo_modes(db_client, alice, bob, monkeypatch):
    course = await setup_course(db_client, alice, monkeypatch)
    cid = course["id"]

    # Demo mode when no LLM configured
    async def no_llm(**_kwargs):
        raise LLMNotConfiguredError("No key")

    monkeypatch.setattr(study_service, "generate_text", no_llm)
    monkeypatch.setattr(summary_service, "generate_text", no_llm)
    await db_client.post(f"{COURSES_BASE}/{cid}/summaries/generate", headers=alice)

    demo_res = await db_client.post(
        f"{COURSES_BASE}/{cid}/flashcards/generate", json={"count": 4}, headers=alice
    )
    assert demo_res.status_code == 201
    demo_cards = demo_res.json()
    assert len(demo_cards) >= 1
    assert demo_cards[0]["generation_mode"] == "demo"

    # AI mode
    async def fake_llm(**_kwargs):
        return LLMResult(
            text=json.dumps(
                {
                    "flashcards": [
                        {
                            "video_number": 1,
                            "topic": "Lists",
                            "question": "Are Python lists mutable?",
                            "answer": "Yes, Python lists are ordered and mutable.",
                        },
                        {
                            "video_number": 1,
                            "topic": "Dictionaries",
                            "question": "How do dictionaries store data?",
                            "answer": "As key-value pairs with unique keys.",
                        },
                    ]
                }
            ),
            model_name="gpt-4o-mini",
            provider="openai",
        )

    monkeypatch.setattr(study_service, "generate_text", fake_llm)
    ai_res = await db_client.post(
        f"{COURSES_BASE}/{cid}/flashcards/generate",
        json={"count": 5, "replace": True},
        headers=alice,
    )
    assert ai_res.status_code == 201
    ai_cards = ai_res.json()
    assert len(ai_cards) == 2
    assert ai_cards[0]["generation_mode"] == "ai"
    assert ai_cards[0]["video_title"] == "Lists and Dictionaries"

    # Ownership check
    assert (await db_client.get(f"{COURSES_BASE}/{cid}/flashcards", headers=bob)).status_code == 404


async def test_generate_quiz_submit_attempt_and_calculate_score(
    db_client, alice, bob, monkeypatch
):
    course = await setup_course(db_client, alice, monkeypatch)
    cid = course["id"]

    async def fake_llm(**_kwargs):
        return LLMResult(
            text=json.dumps(
                {
                    "questions": [
                        {
                            "video_number": 1,
                            "question": "Which Python structure is mutable?",
                            "options": ["Tuple", "List", "String", "Integer"],
                            "correct_option_index": 1,
                            "explanation": "Lists are mutable collections.",
                        },
                        {
                            "video_number": 1,
                            "question": "What does a dictionary map?",
                            "options": [
                                "Keys to values",
                                "Indices to types",
                                "Files to folders",
                                "Loops to functions",
                            ],
                            "correct_option_index": 0,
                            "explanation": "Dictionaries map unique keys to values.",
                        },
                    ]
                }
            ),
            model_name="gpt-4o-mini",
            provider="openai",
        )

    monkeypatch.setattr(study_service, "generate_text", fake_llm)

    qz_res = await db_client.post(
        f"{COURSES_BASE}/{cid}/quizzes/generate", json={"num_questions": 3}, headers=alice
    )
    assert qz_res.status_code == 201
    quiz = qz_res.json()
    assert quiz["question_count"] == 2
    assert len(quiz["questions"][0]["options"]) == 4
    # Correct answer & explanation are not leaked before submission
    assert "correct_option_index" not in quiz["questions"][0]

    # Submit 1 right, 1 wrong -> 50.0%
    q0_id = quiz["questions"][0]["id"]
    q1_id = quiz["questions"][1]["id"]
    attempt_res = await db_client.post(
        f"{COURSES_BASE}/{cid}/quizzes/{quiz['id']}/attempts",
        json={
            "answers": [
                {"question_id": q0_id, "selected_index": 1},  # correct
                {"question_id": q1_id, "selected_index": 2},  # wrong
            ]
        },
        headers=alice,
    )
    assert attempt_res.status_code == 201
    attempt = attempt_res.json()
    assert attempt["score"] == 1
    assert attempt["total_questions"] == 2
    assert attempt["percentage"] == 50.0
    assert attempt["feedback"][0]["is_correct"] is True
    assert attempt["feedback"][1]["is_correct"] is False
    assert attempt["feedback"][1]["correct_option_index"] == 0
    assert "Dictionaries map" in attempt["feedback"][1]["explanation"]

    # Attempt is persisted in GET /quizzes overview
    overview = (await db_client.get(f"{COURSES_BASE}/{cid}/quizzes", headers=alice)).json()
    assert len(overview["quizzes"]) == 1
    assert len(overview["attempts"]) == 1
    assert overview["attempts"][0]["percentage"] == 50.0

    # Bob cannot access Alice's quizzes or submit attempts
    assert (await db_client.get(f"{COURSES_BASE}/{cid}/quizzes", headers=bob)).status_code == 404
    assert (
        await db_client.post(
            f"{COURSES_BASE}/{cid}/quizzes/{quiz['id']}/attempts",
            json={"answers": [{"question_id": q0_id, "selected_index": 0}]},
            headers=bob,
        )
    ).status_code == 404
