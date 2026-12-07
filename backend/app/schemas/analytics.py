"""Response schemas for Phase 8 (Progress & Analytics)."""

import uuid
from datetime import datetime

from pydantic import BaseModel

from app.schemas.study import QuizAttemptRead
from app.schemas.summary import VideoSummaryRead


class CourseProgressItem(BaseModel):
    course_id: uuid.UUID
    title: str
    thumbnail_url: str | None
    status: str
    total_videos: int
    completed_videos: int
    remaining_videos: int
    ready_transcripts: int
    summarized_videos: int
    flashcard_count: int
    flashcards_known: int
    quiz_attempts_count: int
    average_quiz_score: float | None
    completion_percentage: float
    last_studied_at: datetime | None
    updated_at: datetime


class StudyActivityItem(BaseModel):
    # video_completed | summary_generated | quiz_attempt | flashcard_reviewed | course_created
    kind: str
    title: str
    course_id: uuid.UUID
    course_title: str
    detail: str | None = None
    timestamp: datetime


class AnalyticsOverviewResponse(BaseModel):
    total_courses: int
    total_videos: int
    completed_videos: int
    remaining_videos: int
    videos_with_transcripts: int
    videos_summarized: int
    overall_completion_percentage: float
    total_flashcards: int
    flashcards_reviewed: int
    flashcards_known: int
    flashcards_need_revision: int
    total_flashcard_reviews: int
    total_quizzes: int
    total_quiz_attempts: int
    average_quiz_score: float | None
    total_chat_messages: int
    learning_streak_days: int
    estimated_time_saved_minutes: int
    time_saved_method: str
    course_progress: list[CourseProgressItem]
    recent_activity: list[StudyActivityItem]
    recent_notes: list[VideoSummaryRead]
    recent_quiz_attempts: list[QuizAttemptRead]
