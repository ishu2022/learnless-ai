"""Domain models. Imported here so Alembic can discover them."""

from app.models.chat_message import ChatMessage  # noqa: F401
from app.models.course import Course  # noqa: F401
from app.models.flashcard import Flashcard  # noqa: F401
from app.models.quiz import Quiz, QuizAttempt, QuizQuestion  # noqa: F401
from app.models.refresh_token import RefreshToken  # noqa: F401
from app.models.summary import VideoSummary  # noqa: F401
from app.models.transcript import Transcript  # noqa: F401
from app.models.user import User  # noqa: F401
from app.models.video import Video  # noqa: F401

__all__ = [
    "ChatMessage",
    "Course",
    "Flashcard",
    "Quiz",
    "QuizAttempt",
    "QuizQuestion",
    "RefreshToken",
    "Transcript",
    "User",
    "Video",
    "VideoSummary",
]
