"""Tests for Phase 4: Transcript extraction, error classification, backoff, cooldown, & retry."""

import asyncio
import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker
from youtube_transcript_api._errors import (
    IpBlocked,
    NoTranscriptFound,
    RequestBlocked,
    TranscriptsDisabled,
    VideoUnavailable,
    YouTubeRequestFailed,
)

from app.core.security import create_access_token
from app.integrations import transcripts as tx_integration
from app.integrations.transcripts import (
    TranscriptData,
    TranscriptFetchError,
    TranscriptNotAvailableError,
    TranscriptRateLimitedError,
    TranscriptSegmentData,
    TranscriptVideoUnavailableError,
)
from app.integrations.youtube import PlaylistData, PlaylistVideo
from app.repositories.user_repository import create_user
from app.services import course_service, transcript_service

COURSES_BASE = "/api/v1/courses"
URL = "https://www.youtube.com/playlist?list=PLphase4"


def _fast_settings(**overrides):
    defaults = {
        "transcript_concurrency": 1,
        "transcript_request_delay_seconds": 0.0,
        "transcript_transient_retries": 2,
        "transcript_backoff_base_seconds": 0.0,
        "transcript_backoff_max_seconds": 15.0,
        "transcript_max_retries": 3,
        "transcript_video_retry_cooldown_seconds": 0,
        "transcript_rate_limit_cooldown_seconds": 120,
        "transcript_course_cooldown_seconds": 0,
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


@pytest.fixture(autouse=True)
async def reset_state_and_settings(monkeypatch):
    await transcript_service.reset_runtime_state()
    monkeypatch.setattr(transcript_service, "get_settings", lambda: _fast_settings())
    yield
    await transcript_service.reset_runtime_state()


async def make_user(db_engine, email):
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        user = await create_user(session, email=email, password_hash="x", full_name="Test User")
        await session.commit()
        return {"Authorization": f"Bearer {create_access_token(user.id)}"}


@pytest.fixture
async def alice(db_engine, db_client):
    return await make_user(db_engine, "alice-p4@example.com")


@pytest.fixture
async def bob(db_engine, db_client):
    return await make_user(db_engine, "bob-p4@example.com")


def sample_playlist():
    return PlaylistData(
        title="Phase 4 Playlist",
        thumbnail_url=None,
        videos=[
            PlaylistVideo(0, "vid_ok", "Intro Video", None, 120),
            PlaylistVideo(1, "vid_nocap", "No Captions Video", None, 90),
            PlaylistVideo(2, "vid_fail", "Transient Fail Video", None, 150),
            PlaylistVideo(3, "vid_unavail", "Gone Video", None, 100),
        ],
    )


async def create_sample_course(db_client, headers, monkeypatch, pl=None):
    async def fake_fetch(_pid):
        return pl or sample_playlist()

    monkeypatch.setattr(course_service, "fetch_playlist", fake_fetch)
    res = await db_client.post(COURSES_BASE, json={"playlist_url": URL}, headers=headers)
    assert res.status_code == 201
    return res.json()


async def test_transcript_endpoints_require_auth(db_client):
    cid = uuid.uuid4()
    vid = uuid.uuid4()
    assert (await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract")).status_code == 401
    assert (await db_client.get(f"{COURSES_BASE}/{cid}/videos/{vid}/transcript")).status_code == 401
    assert (
        await db_client.post(f"{COURSES_BASE}/{cid}/videos/{vid}/transcript/retry")
    ).status_code == 401


async def test_transcript_endpoints_enforce_course_ownership(
    db_client, alice, bob, monkeypatch
):
    course = await create_sample_course(db_client, alice, monkeypatch)
    cid = course["id"]
    vid = course["videos"][0]["id"]

    assert (
        await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract", headers=bob)
    ).status_code == 404
    assert (
        await db_client.get(f"{COURSES_BASE}/{cid}/videos/{vid}/transcript", headers=bob)
    ).status_code == 404
    assert (
        await db_client.post(f"{COURSES_BASE}/{cid}/videos/{vid}/transcript/retry", headers=bob)
    ).status_code == 404


def test_integration_classifies_youtube_exceptions_and_music_only_captions(monkeypatch):
    class FakeApi:
        def __init__(self, **_kwargs):
            pass

        def list(self, video_id):
            if video_id == "disabled":
                raise TranscriptsDisabled(video_id)
            if video_id == "missing":
                raise NoTranscriptFound(video_id, ["en"], {})
            if video_id == "gone":
                raise VideoUnavailable(video_id)
            if video_id == "ip":
                raise IpBlocked(video_id)
            if video_id == "bot":
                raise RequestBlocked(video_id)
            if video_id == "http429":
                raise YouTubeRequestFailed(video_id, Exception("429 Too Many Requests"))
            if video_id == "http503":
                raise YouTubeRequestFailed(video_id, Exception("503 Service Unavailable"))

            class MusicOnlyList:
                def find_manually_created_transcript(self, _langs):
                    raise NoTranscriptFound(video_id, ["en"], {})

                def find_generated_transcript(self, _langs):
                    class Chosen:
                        language_code = "en"
                        is_generated = True

                        def fetch(self):
                            return [
                                {"text": "[Music]", "start": 0.0, "duration": 2.0},
                                {"text": "[Applause]", "start": 2.0, "duration": 2.0},
                                {"text": "♪", "start": 4.0, "duration": 2.0},
                            ]

                    return Chosen()

            return MusicOnlyList()

    monkeypatch.setattr(tx_integration, "YouTubeTranscriptApi", FakeApi)

    with pytest.raises(TranscriptNotAvailableError):
        tx_integration._fetch_sync("disabled")
    with pytest.raises(TranscriptNotAvailableError):
        tx_integration._fetch_sync("missing")
    with pytest.raises(TranscriptNotAvailableError):
        tx_integration._fetch_sync("music_only")
    with pytest.raises(TranscriptVideoUnavailableError):
        tx_integration._fetch_sync("gone")
    with pytest.raises(TranscriptRateLimitedError):
        tx_integration._fetch_sync("ip")
    with pytest.raises(TranscriptRateLimitedError):
        tx_integration._fetch_sync("bot")
    with pytest.raises(TranscriptRateLimitedError):
        tx_integration._fetch_sync("http429")
    with pytest.raises(TranscriptFetchError):
        tx_integration._fetch_sync("http503")


async def test_batch_extract_classifies_statuses_without_stopping_on_non_rate_errors(
    db_client, alice, monkeypatch
):
    course = await create_sample_course(db_client, alice, monkeypatch)
    cid = course["id"]

    async def fake_fetch_transcript(youtube_video_id: str, **_kwargs):
        if youtube_video_id == "vid_ok":
            return TranscriptData(
                language="en",
                is_auto_generated=False,
                full_text="Welcome to neural networks and gradient descent optimization.",
                segments=[
                    TranscriptSegmentData("Welcome to neural networks", 0.0, 2.5),
                    TranscriptSegmentData("and gradient descent optimization.", 2.5, 2.0),
                ],
                word_count=8,
            )
        if youtube_video_id == "vid_nocap":
            raise TranscriptNotAvailableError("No captions available for this video.")
        if youtube_video_id == "vid_unavail":
            raise TranscriptVideoUnavailableError("Video unavailable on YouTube.")
        raise TranscriptFetchError("Temporary YouTube 503 error.")

    monkeypatch.setattr(transcript_service, "fetch_transcript", fake_fetch_transcript)

    res = await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract", headers=alice)
    assert res.status_code == 200
    body = res.json()
    assert body["processed_count"] == 4
    assert body["ready_count"] == 1
    assert body["no_transcript_count"] == 1
    assert body["unavailable_count"] == 1
    assert body["failed_count"] == 1
    assert body["rate_limited_count"] == 0
    assert body["course_status"] == "partial"

    by_yt = {v["youtube_video_id"]: v for v in body["videos"]}
    assert by_yt["vid_ok"]["status"] == "ready"
    assert by_yt["vid_ok"]["can_retry"] is False
    assert by_yt["vid_nocap"]["status"] == "no_transcript"
    assert by_yt["vid_nocap"]["can_retry"] is False
    assert by_yt["vid_unavail"]["status"] == "unavailable"
    assert by_yt["vid_unavail"]["can_retry"] is False
    assert by_yt["vid_fail"]["status"] == "failed"
    assert by_yt["vid_fail"]["can_retry"] is True


async def test_exponential_backoff_on_transient_errors_and_no_backoff_on_no_transcript(
    db_client, alice, monkeypatch
):
    pl = PlaylistData(
        title="Backoff Playlist",
        thumbnail_url=None,
        videos=[
            PlaylistVideo(0, "vid_flaky", "Flaky Video", None, 100),
            PlaylistVideo(1, "vid_nocap", "No Cap Video", None, 100),
        ],
    )
    course = await create_sample_course(db_client, alice, monkeypatch, pl=pl)
    cid = course["id"]

    monkeypatch.setattr(
        transcript_service,
        "get_settings",
        lambda: _fast_settings(
            transcript_transient_retries=2,
            transcript_backoff_base_seconds=1.5,
            transcript_backoff_max_seconds=10.0,
            transcript_request_delay_seconds=0.0,
        ),
    )

    sleeps: list[float] = []

    async def fake_sleep(seconds: float):
        sleeps.append(seconds)

    monkeypatch.setattr(transcript_service.asyncio, "sleep", fake_sleep)

    attempts = {"vid_flaky": 0, "vid_nocap": 0}

    async def fake_fetch(vid: str, **_kwargs):
        attempts[vid] += 1
        if vid == "vid_flaky":
            if attempts[vid] < 3:
                raise TranscriptFetchError("Temporary timeout")
            return TranscriptData(
                language="en",
                is_auto_generated=False,
                full_text="Recovered after exponential backoff with enough words here.",
                segments=[TranscriptSegmentData("Recovered after exponential backoff.", 0.0, 2.0)],
                word_count=8,
            )
        raise TranscriptNotAvailableError("No captions")

    monkeypatch.setattr(transcript_service, "fetch_transcript", fake_fetch)
    res = await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract", headers=alice)
    assert res.status_code == 200
    assert attempts["vid_flaky"] == 3
    assert attempts["vid_nocap"] == 1  # never auto-retried for missing captions
    assert sleeps == [1.5, 3.0]


async def test_bulk_pacing_delay_and_immediate_pause_on_rate_limit_with_cooldown(
    db_client, alice, monkeypatch
):
    pl = PlaylistData(
        title="Large Playlist",
        thumbnail_url=None,
        videos=[
            PlaylistVideo(0, "v0", "Video 0", None, 60),
            PlaylistVideo(1, "v1", "Video 1", None, 60),
            PlaylistVideo(2, "v2", "Video 2", None, 60),
            PlaylistVideo(3, "v3", "Video 3", None, 60),
        ],
    )
    course = await create_sample_course(db_client, alice, monkeypatch, pl=pl)
    cid = course["id"]

    monkeypatch.setattr(
        transcript_service,
        "get_settings",
        lambda: _fast_settings(
            transcript_request_delay_seconds=2.0,
            transcript_rate_limit_cooldown_seconds=120,
        ),
    )

    sleeps: list[float] = []

    async def fake_sleep(seconds: float):
        sleeps.append(seconds)

    monkeypatch.setattr(transcript_service.asyncio, "sleep", fake_sleep)

    called: list[str] = []

    async def fake_fetch(vid: str, **_kwargs):
        called.append(vid)
        if vid == "v0":
            return TranscriptData(
                language="en",
                is_auto_generated=False,
                full_text="Video zero transcript extracted cleanly with plenty of words.",
                segments=[TranscriptSegmentData("Video zero transcript.", 0.0, 2.0)],
                word_count=9,
            )
        raise TranscriptRateLimitedError(
            "YouTube is temporarily limiting caption requests. Please wait before trying again."
        )

    monkeypatch.setattr(transcript_service, "fetch_transcript", fake_fetch)

    res = await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract", headers=alice)
    assert res.status_code == 200
    body = res.json()

    # Stopped immediately on v1 rate limit; v2 and v3 were never sent to YouTube!
    assert called == ["v0", "v1"]
    assert sleeps == [2.0]  # pacing delay before v1
    assert body["rate_limited"] is True
    assert body["ready_count"] == 1
    assert body["rate_limited_count"] == 1
    assert body["failed_count"] == 0
    assert body["extraction_cooldown_until"] is not None

    by_yt = {v["youtube_video_id"]: v for v in body["videos"]}
    assert by_yt["v0"]["status"] == "ready"
    assert by_yt["v1"]["status"] == "rate_limited"
    assert by_yt["v1"]["can_retry"] is False
    assert by_yt["v2"]["status"] == "pending"
    assert by_yt["v3"]["status"] == "pending"

    # Cooldown prevents both bulk extract and single-video retry without hitting YouTube.
    blocked_bulk = await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract", headers=alice)
    assert blocked_bulk.status_code == 429
    assert called == ["v0", "v1"]

    v1_id = by_yt["v1"]["id"]
    blocked_retry = await db_client.post(
        f"{COURSES_BASE}/{cid}/videos/{v1_id}/transcript/retry", headers=alice
    )
    assert blocked_retry.status_code == 429
    assert called == ["v0", "v1"]


async def test_individual_video_retry_and_max_retry_limit(
    db_client, alice, monkeypatch
):
    pl = PlaylistData(
        title="Retry Limit Playlist",
        thumbnail_url=None,
        videos=[
            PlaylistVideo(0, "vid_target", "Target Video", None, 60),
            PlaylistVideo(1, "vid_other", "Other Video", None, 60),
        ],
    )
    course = await create_sample_course(db_client, alice, monkeypatch, pl=pl)
    cid = course["id"]
    target_id = course["videos"][0]["id"]

    monkeypatch.setattr(
        transcript_service,
        "get_settings",
        lambda: _fast_settings(
            transcript_max_retries=2,
            transcript_transient_retries=0,
            transcript_video_retry_cooldown_seconds=0,
        ),
    )

    called: list[str] = []

    async def always_fail(vid: str, **_kwargs):
        called.append(vid)
        raise TranscriptFetchError("Temporary glitch")

    monkeypatch.setattr(transcript_service, "fetch_transcript", always_fail)

    # Retry #1 (only touches vid_target, never vid_other)
    r1 = await db_client.post(
        f"{COURSES_BASE}/{cid}/videos/{target_id}/transcript/retry", headers=alice
    )
    assert r1.status_code == 200
    assert r1.json()["video"]["retry_count"] == 1
    assert r1.json()["video"]["can_retry"] is True
    assert called == ["vid_target"]

    # Retry #2 (with cooldown=0 so retry is immediately allowed until max_retries)
    r2 = await db_client.post(
        f"{COURSES_BASE}/{cid}/videos/{target_id}/transcript/retry", headers=alice
    )
    assert r2.status_code == 200
    assert r2.json()["video"]["retry_count"] == 2
    assert r2.json()["video"]["can_retry"] is False
    assert "Maximum retry limit" in r2.json()["video"]["retry_blocked_reason"]

    # Retry #3 exceeds max_retries (2) -> 429
    r3 = await db_client.post(
        f"{COURSES_BASE}/{cid}/videos/{target_id}/transcript/retry", headers=alice
    )
    assert r3.status_code == 429
    assert called == ["vid_target", "vid_target"]


async def test_duplicate_extraction_requests_are_rejected_and_existing_transcripts_preserved(
    db_client, alice, monkeypatch
):
    pl = PlaylistData(
        title="Preserve & Lock Playlist",
        thumbnail_url=None,
        videos=[
            PlaylistVideo(0, "vid_ready", "Ready Video", None, 60),
            PlaylistVideo(1, "vid_slow", "Slow Video", None, 60),
        ],
    )
    course = await create_sample_course(db_client, alice, monkeypatch, pl=pl)
    cid = course["id"]
    ready_id = course["videos"][0]["id"]

    async def first_run(vid: str, **_kwargs):
        if vid == "vid_ready":
            return TranscriptData(
                language="en",
                is_auto_generated=False,
                full_text="Original preserved transcript with enough words to keep.",
                segments=[TranscriptSegmentData("Original preserved transcript.", 0.0, 2.0)],
                word_count=8,
            )
        raise TranscriptFetchError("First attempt failed")

    monkeypatch.setattr(transcript_service, "fetch_transcript", first_run)
    res1 = await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract", headers=alice)
    assert res1.status_code == 200
    assert res1.json()["ready_count"] == 1

    # Duplicate active-job check
    transcript_service._active_course_jobs.add(uuid.UUID(cid))
    dup_res = await db_client.post(f"{COURSES_BASE}/{cid}/transcripts/extract", headers=alice)
    assert dup_res.status_code == 409
    transcript_service._active_course_jobs.clear()

    # Even with force=True, a subsequent rate-limit/failure NEVER deletes or overwrites vid_ready!
    async def second_run_fails(_vid: str, **_kwargs):
        raise TranscriptFetchError("Now failing")

    monkeypatch.setattr(transcript_service, "fetch_transcript", second_run_fails)
    res2 = await db_client.post(
        f"{COURSES_BASE}/{cid}/transcripts/extract", json={"force": True}, headers=alice
    )
    assert res2.status_code == 200
    by_yt = {v["youtube_video_id"]: v for v in res2.json()["videos"]}
    assert by_yt["vid_ready"]["status"] == "ready"
    assert by_yt["vid_ready"]["has_transcript"] is True

    tx = await db_client.get(f"{COURSES_BASE}/{cid}/videos/{ready_id}/transcript", headers=alice)
    assert tx.status_code == 200
    assert "Original preserved transcript" in tx.json()["full_text"]
    assert asyncio.iscoroutinefunction(transcript_service.extract_course_transcripts)
