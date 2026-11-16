"""Tests for the course repository, run against the separate test database."""

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.integrations.youtube import PlaylistVideo
from app.models.video import Video
from app.repositories import course_repository as repo
from app.repositories.user_repository import create_user


@pytest.fixture
async def db(db_engine):
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as session:
        yield session


async def make_user(db, email="a@example.com"):
    return await create_user(db, email=email, password_hash="x", full_name="Test User")


async def make_course(db, user, playlist_id="PL1", title="Course"):
    return await repo.create_course(
        db,
        user_id=user.id,
        title=title,
        playlist_id=playlist_id,
        playlist_url=f"https://www.youtube.com/playlist?list={playlist_id}",
        thumbnail_url=None,
    )


def pv(position, video_id=None, title=None):
    return PlaylistVideo(
        position=position,
        youtube_video_id=video_id or f"vid{position}",
        title=title or f"Video {position}",
        thumbnail_url=None,
        duration_seconds=60 * (position + 1),
    )


async def test_create_course_and_videos_returns_them_in_playlist_order(db):
    user = await make_user(db)
    course = await make_course(db, user)
    # Saved out of order on purpose: the query must sort by position.
    await repo.create_videos(db, course_id=course.id, videos=[pv(2), pv(0), pv(1)])
    await db.commit()

    videos = await repo.list_videos_for_course(db, course.id)
    assert [v.position for v in videos] == [0, 1, 2]
    assert videos[0].title == "Video 0"
    assert videos[0].duration_seconds == 60
    assert videos[0].status == "pending"
    assert course.status == "pending"
    assert course.id is not None
    assert course.created_at is not None


async def test_same_video_can_appear_twice_in_one_course(db):
    user = await make_user(db)
    course = await make_course(db, user)
    await repo.create_videos(
        db, course_id=course.id, videos=[pv(0, video_id="same"), pv(1, video_id="same")]
    )
    videos = await repo.list_videos_for_course(db, course.id)
    assert len(videos) == 2


async def test_duplicate_position_in_a_course_is_rejected(db):
    user = await make_user(db)
    course = await make_course(db, user)
    with pytest.raises(IntegrityError):
        await repo.create_videos(db, course_id=course.id, videos=[pv(0), pv(0, video_id="other")])


async def test_user_cannot_save_the_same_playlist_twice(db):
    user = await make_user(db)
    await make_course(db, user, playlist_id="PLdup")
    with pytest.raises(IntegrityError):
        await make_course(db, user, playlist_id="PLdup")


async def test_different_users_can_save_the_same_playlist(db):
    first = await make_user(db, "a@example.com")
    second = await make_user(db, "b@example.com")
    await make_course(db, first, playlist_id="PLshared")
    await make_course(db, second, playlist_id="PLshared")  # no error


async def test_get_course_by_playlist_finds_only_that_users_course(db):
    first = await make_user(db, "a@example.com")
    second = await make_user(db, "b@example.com")
    course = await make_course(db, first, playlist_id="PLx")

    found = await repo.get_course_by_playlist(db, user_id=first.id, playlist_id="PLx")
    assert found is not None and found.id == course.id
    assert await repo.get_course_by_playlist(db, user_id=second.id, playlist_id="PLx") is None
    assert await repo.get_course_by_playlist(db, user_id=first.id, playlist_id="PLother") is None


async def test_get_course_for_user_hides_other_users_courses(db):
    owner = await make_user(db, "a@example.com")
    other = await make_user(db, "b@example.com")
    course = await make_course(db, owner)

    assert (await repo.get_course_for_user(db, course_id=course.id, user_id=owner.id)).id == course.id
    # Another user's course looks exactly like a missing one.
    assert await repo.get_course_for_user(db, course_id=course.id, user_id=other.id) is None


async def test_list_courses_returns_only_own_courses_newest_first(db):
    owner = await make_user(db, "a@example.com")
    other = await make_user(db, "b@example.com")
    first = await make_course(db, owner, playlist_id="PL1", title="First")
    await db.commit()  # separate transactions, so created_at differs
    second = await make_course(db, owner, playlist_id="PL2", title="Second")
    await db.commit()
    await make_course(db, other, playlist_id="PL3", title="Not mine")
    await db.commit()

    courses = await repo.list_courses_for_user(db, owner.id)
    assert [c.id for c in courses] == [second.id, first.id]


async def test_list_courses_is_empty_for_a_new_user(db):
    user = await make_user(db)
    assert await repo.list_courses_for_user(db, user.id) == []


async def test_rename_course_changes_title(db):
    user = await make_user(db)
    course = await make_course(db, user, title="Old")
    renamed = await repo.rename_course(db, course, "New")
    assert renamed.title == "New"
    again = await repo.get_course_for_user(db, course_id=course.id, user_id=user.id)
    assert again.title == "New"


async def test_rename_course_updates_updated_at(db):
    user = await make_user(db)
    course = await make_course(db, user, title="Old")
    await db.commit()
    before = course.updated_at

    await repo.rename_course(db, course, "New")
    await db.commit()
    assert course.updated_at > before


async def test_delete_course_also_deletes_its_videos_and_only_its_own(db):
    user = await make_user(db)
    doomed = await make_course(db, user, playlist_id="PLa")
    kept = await make_course(db, user, playlist_id="PLb")
    await repo.create_videos(db, course_id=doomed.id, videos=[pv(0), pv(1)])
    await repo.create_videos(db, course_id=kept.id, videos=[pv(0)])
    await db.commit()

    await repo.delete_course(db, doomed)
    await db.commit()

    assert await repo.get_course_for_user(db, course_id=doomed.id, user_id=user.id) is None
    assert await repo.list_videos_for_course(db, doomed.id) == []
    remaining = await db.scalar(select(func.count()).select_from(Video))
    assert remaining == 1  # only the other course's video is left