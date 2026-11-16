"""Tests for the course service. Uses the test database and a fake YouTube client."""

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.integrations.youtube import (
    PlaylistData,
    PlaylistNotAvailableError,
    PlaylistTooLargeError,
    PlaylistVideo,
    YouTubeUnavailableError,
)
from app.repositories import course_repository as repo
from app.repositories.user_repository import create_user
from app.schemas.course import CourseCreateRequest, CourseRenameRequest
from app.services import course_service as service

URL = "https://www.youtube.com/playlist?list=PLabc"


@pytest.fixture
async def db(db_engine):
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        yield session


async def make_user(db, email="a@example.com"):
    user = await create_user(db, email=email, password_hash="x", full_name="Test User")
    await db.commit()  # committed, so a rollback in the service cannot remove it
    return user


def video(position):
    return PlaylistVideo(
        position=position,
        youtube_video_id=f"vid{position}",
        title=f"Video {position}",
        thumbnail_url=None,
        duration_seconds=60,
    )


def playlist(count=3):
    return PlaylistData(
        title="My Course",
        thumbnail_url="https://img.example/pl.jpg",
        videos=[video(i) for i in range(count)],
    )


def fake_youtube(monkeypatch, result):
    """Replace the YouTube client. `result` is a PlaylistData to return or an error to raise."""
    calls = []

    async def fake_fetch(playlist_id):
        calls.append(playlist_id)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(service, "fetch_playlist", fake_fetch)
    return calls


def request(url=URL):
    return CourseCreateRequest(playlist_url=url)


async def test_create_course_saves_course_and_videos_in_order(db, monkeypatch):
    user = await make_user(db)
    user_id = user.id
    calls = fake_youtube(monkeypatch, playlist(3))

    course, videos = await service.create_course(db, user, request())

    assert calls == ["PLabc"]
    assert course.title == "My Course"
    assert course.playlist_id == "PLabc"
    assert course.playlist_url == URL
    assert [v.position for v in videos] == [0, 1, 2]

    # Saved for real, not just returned.
    saved = await repo.list_courses_for_user(db, user_id)
    assert [c.id for c in saved] == [course.id]
    assert len(await repo.list_videos_for_course(db, course.id)) == 3


async def test_create_course_cleans_a_watch_url_to_the_playlist_id(db, monkeypatch):
    user = await make_user(db)
    calls = fake_youtube(monkeypatch, playlist(1))
    watch_url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc"

    course, _ = await service.create_course(db, user, request(watch_url))

    assert calls == ["PLabc"]
    assert course.playlist_url == URL


@pytest.mark.parametrize(
    "bad_url",
    [
        "https://example.com/playlist?list=PLabc",
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "https://www.youtube.com/playlist?list=RDmix",
        "not a link at all",
    ],
)
async def test_invalid_url_gives_422_and_never_calls_youtube(db, monkeypatch, bad_url):
    user = await make_user(db)
    calls = fake_youtube(monkeypatch, playlist())

    with pytest.raises(HTTPException) as exc:
        await service.create_course(db, user, request(bad_url))

    assert exc.value.status_code == 422
    assert calls == []


async def test_duplicate_playlist_gives_409_and_does_not_call_youtube_again(db, monkeypatch):
    user = await make_user(db)
    user_id = user.id
    calls = fake_youtube(monkeypatch, playlist())
    await service.create_course(db, user, request())

    with pytest.raises(HTTPException) as exc:
        await service.create_course(db, user, request())

    assert exc.value.status_code == 409
    assert calls == ["PLabc"]  # called once, for the first save only
    assert len(await repo.list_courses_for_user(db, user_id)) == 1


async def test_two_users_can_save_the_same_playlist(db, monkeypatch):
    first = await make_user(db, "a@example.com")
    second = await make_user(db, "b@example.com")
    fake_youtube(monkeypatch, playlist())

    await service.create_course(db, first, request())
    await service.create_course(db, second, request())  # no error


@pytest.mark.parametrize(
    ("error", "expected_status"),
    [
        (PlaylistNotAvailableError("This playlist is private, deleted or does not exist."), 422),
        (PlaylistTooLargeError(300, 200), 422),
        (YouTubeUnavailableError("YouTube is unavailable right now. Please try again later."), 503),
    ],
)
async def test_youtube_errors_become_the_right_http_status_and_save_nothing(
    db, monkeypatch, error, expected_status
):
    user = await make_user(db)
    user_id = user.id
    fake_youtube(monkeypatch, error)

    with pytest.raises(HTTPException) as exc:
        await service.create_course(db, user, request())

    assert exc.value.status_code == expected_status
    assert await repo.list_courses_for_user(db, user_id) == []


async def test_a_failure_while_saving_videos_leaves_no_half_saved_course(db, monkeypatch):
    user = await make_user(db)
    user_id = user.id
    # Two videos with the same position break the database rule, after the course row is added.
    broken = PlaylistData(title="Broken", thumbnail_url=None, videos=[video(0), video(0)])
    fake_youtube(monkeypatch, broken)

    with pytest.raises(IntegrityError):
        await service.create_course(db, user, request())

    assert await repo.list_courses_for_user(db, user_id) == []


async def test_two_requests_at_the_same_moment_give_409_not_a_server_error(db, monkeypatch):
    user = await make_user(db)
    user_id = user.id
    fake_youtube(monkeypatch, playlist())
    await service.create_course(db, user, request())  # the "other" request got there first

    # Pretend the duplicate check was done too early: it says "no course yet" the first time.
    real_lookup = repo.get_course_by_playlist
    lookups = []

    async def late_lookup(db, *, user_id, playlist_id):
        lookups.append(1)
        if len(lookups) == 1:
            return None
        return await real_lookup(db, user_id=user_id, playlist_id=playlist_id)

    monkeypatch.setattr(repo, "get_course_by_playlist", late_lookup)

    with pytest.raises(HTTPException) as exc:
        await service.create_course(db, user, request())

    assert exc.value.status_code == 409
    assert len(await repo.list_courses_for_user(db, user_id)) == 1  # the first course survived


async def test_list_courses_only_returns_the_users_own(db, monkeypatch):
    mine = await make_user(db, "a@example.com")
    other = await make_user(db, "b@example.com")
    fake_youtube(monkeypatch, playlist())
    course, _ = await service.create_course(db, mine, request())
    await service.create_course(db, other, request())

    courses = await service.list_courses(db, mine)

    assert [c.id for c in courses] == [course.id]


async def test_get_course_detail_returns_videos_in_order(db, monkeypatch):
    user = await make_user(db)
    fake_youtube(monkeypatch, playlist(4))
    course, _ = await service.create_course(db, user, request())

    found, videos = await service.get_course_detail(db, user, course.id)

    assert found.id == course.id
    assert [v.position for v in videos] == [0, 1, 2, 3]


async def test_other_users_course_looks_exactly_like_a_missing_one(db, monkeypatch):
    owner = await make_user(db, "a@example.com")
    other = await make_user(db, "b@example.com")
    fake_youtube(monkeypatch, playlist())
    course, _ = await service.create_course(db, owner, request())

    import uuid

    attempts = [
        service.get_course_detail(db, other, course.id),
        service.rename_course(db, other, course.id, CourseRenameRequest(title="Hacked")),
        service.delete_course(db, other, course.id),
        service.get_course_detail(db, owner, uuid.uuid4()),  # really missing
    ]
    for attempt in attempts:
        with pytest.raises(HTTPException) as exc:
            await attempt
        assert exc.value.status_code == 404
        assert exc.value.detail == "Course not found"

    # And nothing changed for the real owner.
    found, _ = await service.get_course_detail(db, owner, course.id)
    assert found.title == "My Course"


async def test_rename_course_saves_the_new_title(db, monkeypatch):
    user = await make_user(db)
    fake_youtube(monkeypatch, playlist())
    course, _ = await service.create_course(db, user, request())

    renamed = await service.rename_course(db, user, course.id, CourseRenameRequest(title="  New name  "))

    assert renamed.title == "New name"
    found, _ = await service.get_course_detail(db, user, course.id)
    assert found.title == "New name"


async def test_delete_course_removes_it_and_its_videos(db, monkeypatch):
    user = await make_user(db)
    fake_youtube(monkeypatch, playlist(3))
    course, _ = await service.create_course(db, user, request())
    course_id = course.id

    await service.delete_course(db, user, course_id)

    with pytest.raises(HTTPException) as exc:
        await service.get_course_detail(db, user, course_id)
    assert exc.value.status_code == 404
    assert await repo.list_videos_for_course(db, course_id) == []