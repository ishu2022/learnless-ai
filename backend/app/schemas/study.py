"""Request and response schemas for Phase 6 (Flashcards and Quizzes)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class FlashcardRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    video_id: uuid.UUID | None
    video_title: str | None = None
    position: int
    question: str
    answer: str
    topic: str | None
    generation_mode: str
    confidence: str = "unreviewed"
    review_count: int = 0
    last_reviewed_at: datetime | None = None
    created_at: datetime


class FlashcardReviewRequest(BaseModel):
    confidence: Literal["known", "needs_review"]


class FlashcardGenerateRequest(BaseModel):
    count: int = Field(default=10, ge=3, le=30)
    video_id: uuid.UUID | None = None
    replace: bool = True


class QuizQuestionPublicRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    quiz_id: uuid.UUID
    video_id: uuid.UUID | None
    video_title: str | None = None
    position: int
    question: str
    options: list[str]


class QuizRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    title: str
    generation_mode: str
    question_count: int
    questions: list[QuizQuestionPublicRead]
    created_at: datetime


class QuizGenerateRequest(BaseModel):
    num_questions: int = Field(default=5, ge=3, le=15)
    video_id: uuid.UUID | None = None
    title: str | None = Field(default=None, max_length=255)


class QuizAnswerSubmission(BaseModel):
    question_id: uuid.UUID
    selected_index: int = Field(ge=0, le=3)


class QuizAttemptCreateRequest(BaseModel):
    answers: list[QuizAnswerSubmission] = Field(min_length=1)


class QuizAttemptQuestionFeedback(BaseModel):
    question_id: uuid.UUID
    position: int
    question: str
    options: list[str]
    selected_index: int
    correct_option_index: int
    is_correct: bool
    explanation: str


class QuizAttemptRead(BaseModel):
    id: uuid.UUID
    quiz_id: uuid.UUID
    quiz_title: str
    score: int
    total_questions: int
    percentage: float
    feedback: list[QuizAttemptQuestionFeedback]
    created_at: datetime


class QuizzesOverviewResponse(BaseModel):
    quizzes: list[QuizRead]
    attempts: list[QuizAttemptRead]
