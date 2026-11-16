"""The Course table: one saved YouTube playlist (a learning workspace) per row."""

import enum
import uuid

from sqlalchemy import ForeignKey, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.mixins import TimestampMixin, UUIDPrimaryKeyMixin


class CourseStatus(str, enum.Enum):
    """Where a course is in processing. Later phases add more values."""

    PENDING = "pending"


class Course(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "courses"
    __table_args__ = (
        # A user can save each playlist only once.
        UniqueConstraint("user_id", "playlist_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    playlist_id: Mapped[str] = mapped_column(String(64), nullable=False)
    playlist_url: Mapped[str] = mapped_column(String(512), nullable=False)
    thumbnail_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    status: Mapped[str] = mapped_column(
        String(32),
        default=CourseStatus.PENDING.value,
        server_default=CourseStatus.PENDING.value,
        nullable=False,
    )
    status_message: Mapped[str | None] = mapped_column(Text, nullable=True)