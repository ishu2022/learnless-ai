"""Phase 6 endpoints: Flashcards, Quizzes, and Quiz Attempts."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.study import (
    FlashcardGenerateRequest,
    FlashcardRead,
    FlashcardReviewRequest,
    QuizAttemptCreateRequest,
    QuizAttemptRead,
    QuizGenerateRequest,
    QuizRead,
    QuizzesOverviewResponse,
)
from app.services import study_service

router = APIRouter(prefix="/courses/{course_id}", tags=["study"])


@router.get("/flashcards", response_model=list[FlashcardRead])
async def list_flashcards(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[FlashcardRead]:
    """List flashcards saved for an owned course."""
    return await study_service.list_flashcards(db, current_user, course_id)


@router.post(
    "/flashcards/generate",
    response_model=list[FlashcardRead],
    status_code=status.HTTP_201_CREATED,
)
async def generate_flashcards(
    course_id: uuid.UUID,
    payload: FlashcardGenerateRequest | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[FlashcardRead]:
    """Generate flashcards strictly from available course content."""
    return await study_service.generate_flashcards(
        db, current_user, course_id, payload or FlashcardGenerateRequest()
    )


@router.patch(
    "/flashcards/{flashcard_id}/review",
    response_model=FlashcardRead,
)
async def review_flashcard(
    course_id: uuid.UUID,
    flashcard_id: uuid.UUID,
    payload: FlashcardReviewRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> FlashcardRead:
    """Record a flashcard review ('known' or 'needs_review') in PostgreSQL."""
    return await study_service.review_flashcard(
        db, current_user, course_id, flashcard_id, payload
    )


@router.get("/quizzes", response_model=QuizzesOverviewResponse)
async def list_quizzes(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QuizzesOverviewResponse:
    """List quizzes and the user's past attempts for an owned course."""
    return await study_service.list_quizzes_overview(db, current_user, course_id)


@router.post(
    "/quizzes/generate",
    response_model=QuizRead,
    status_code=status.HTTP_201_CREATED,
)
async def generate_quiz(
    course_id: uuid.UUID,
    payload: QuizGenerateRequest | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QuizRead:
    """Generate a 4-option MCQ quiz strictly from available course content."""
    return await study_service.generate_quiz(
        db, current_user, course_id, payload or QuizGenerateRequest()
    )


@router.post(
    "/quizzes/{quiz_id}/attempts",
    response_model=QuizAttemptRead,
    status_code=status.HTTP_201_CREATED,
)
async def submit_quiz_attempt(
    course_id: uuid.UUID,
    quiz_id: uuid.UUID,
    payload: QuizAttemptCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QuizAttemptRead:
    """Grade and save a quiz attempt, returning explanations and score."""
    return await study_service.submit_quiz_attempt(
        db, current_user, course_id, quiz_id, payload
    )
