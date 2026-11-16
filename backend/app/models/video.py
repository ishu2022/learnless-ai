"""The Video table: one row per video in a course, kept in playlist order."""

import enum
import uuid

from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.mixins import TimestampMixin, UUIDPrimaryKeyMixin


class VideoStatus(str, enum.Enum):
    """Where a video is in processing. Later phases add more values."""

    PENDING = "pending"
    UNAVAILABLE = "unavailable"  # deleted or private on YouTube


class Video(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "videos"
    __table_args__ = (
        # Each position in a course is used once. youtube_video_id is NOT unique
        # on purpose: YouTube allows the same video twice in one playlist.
        UniqueConstraint("course_id", "position"),
    )

    course_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("courses.id", ondelete="CASCADE"),
        nullable=False,
    )
    youtube_video_id: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    thumbnail_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    status: Mapped[str] = mapped_column(
        String(32),
        default=VideoStatus.PENDING.value,
        server_default=VideoStatus.PENDING.value,
        nullable=False,
    )