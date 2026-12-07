"""Database access for Flashcards, Quizzes, QuizQuestions, and QuizAttempts."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.flashcard import Flashcard
from app.models.quiz import Quiz, QuizAttempt, QuizQuestion


async def list_flashcards_for_course(db: AsyncSession, course_id: uuid.UUID) -> list[Flashcard]:
    result = await db.execute(
        select(Flashcard)
        .where(Flashcard.course_id == course_id)
        .order_by(Flashcard.position, Flashcard.created_at)
    )
    return list(result.scalars().all())


async def get_flashcard_for_course(
    db: AsyncSession, *, flashcard_id: uuid.UUID, course_id: uuid.UUID
) -> Flashcard | None:
    result = await db.execute(
        select(Flashcard).where(
            Flashcard.id == flashcard_id, Flashcard.course_id == course_id
        )
    )
    return result.scalar_one_or_none()


async def update_flashcard_review(
    db: AsyncSession, card: Flashcard, confidence: str
) -> Flashcard:
    card.confidence = confidence
    card.review_count += 1
    card.last_reviewed_at = datetime.now(UTC)
    await db.flush()
    await db.refresh(card)
    return card


async def delete_flashcards_for_course(
    db: AsyncSession, course_id: uuid.UUID, video_id: uuid.UUID | None = None
) -> None:
    stmt = delete(Flashcard).where(Flashcard.course_id == course_id)
    if video_id is not None:
        stmt = stmt.where(Flashcard.video_id == video_id)
    await db.execute(stmt)
    await db.flush()


async def create_flashcards(
    db: AsyncSession,
    *,
    course_id: uuid.UUID,
    items: list[dict],
    generation_mode: str,
    start_position: int = 0,
) -> list[Flashcard]:
    rows = [
        Flashcard(
            course_id=course_id,
            video_id=item.get("video_id"),
            position=start_position + idx,
            question=item["question"],
            answer=item["answer"],
            topic=item.get("topic"),
            generation_mode=generation_mode,
        )
        for idx, item in enumerate(items)
    ]
    db.add_all(rows)
    await db.flush()
    return rows


async def list_quizzes_for_course(db: AsyncSession, course_id: uuid.UUID) -> list[Quiz]:
    result = await db.execute(
        select(Quiz).where(Quiz.course_id == course_id).order_by(Quiz.created_at.desc())
    )
    return list(result.scalars().all())


async def get_quiz_for_course(
    db: AsyncSession, *, quiz_id: uuid.UUID, course_id: uuid.UUID
) -> Quiz | None:
    result = await db.execute(
        select(Quiz).where(Quiz.id == quiz_id, Quiz.course_id == course_id)
    )
    return result.scalar_one_or_none()


async def list_questions_for_quiz(db: AsyncSession, quiz_id: uuid.UUID) -> list[QuizQuestion]:
    result = await db.execute(
        select(QuizQuestion)
        .where(QuizQuestion.quiz_id == quiz_id)
        .order_by(QuizQuestion.position)
    )
    return list(result.scalars().all())


async def list_questions_for_quizzes(
    db: AsyncSession, quiz_ids: list[uuid.UUID]
) -> list[QuizQuestion]:
    if not quiz_ids:
        return []
    result = await db.execute(
        select(QuizQuestion)
        .where(QuizQuestion.quiz_id.in_(quiz_ids))
        .order_by(QuizQuestion.position)
    )
    return list(result.scalars().all())


async def create_quiz_with_questions(
    db: AsyncSession,
    *,
    course_id: uuid.UUID,
    title: str,
    generation_mode: str,
    questions: list[dict],
) -> tuple[Quiz, list[QuizQuestion]]:
    quiz = Quiz(
        course_id=course_id,
        title=title[:255],
        generation_mode=generation_mode,
    )
    db.add(quiz)
    await db.flush()
    await db.refresh(quiz)

    q_rows = [
        QuizQuestion(
            quiz_id=quiz.id,
            video_id=item.get("video_id"),
            position=idx,
            question=item["question"],
            options=item["options"],
            correct_option_index=item["correct_option_index"],
            explanation=item["explanation"],
        )
        for idx, item in enumerate(questions)
    ]
    db.add_all(q_rows)
    await db.flush()
    return quiz, q_rows


async def create_quiz_attempt(
    db: AsyncSession,
    *,
    quiz_id: uuid.UUID,
    user_id: uuid.UUID,
    score: int,
    total_questions: int,
    percentage: float,
    answers: list[dict],
) -> QuizAttempt:
    attempt = QuizAttempt(
        quiz_id=quiz_id,
        user_id=user_id,
        score=score,
        total_questions=total_questions,
        percentage=percentage,
        answers=answers,
    )
    db.add(attempt)
    await db.flush()
    await db.refresh(attempt)
    return attempt


async def list_attempts_for_course(
    db: AsyncSession, *, course_id: uuid.UUID, user_id: uuid.UUID
) -> list[tuple[QuizAttempt, Quiz]]:
    result = await db.execute(
        select(QuizAttempt, Quiz)
        .join(Quiz, Quiz.id == QuizAttempt.quiz_id)
        .where(Quiz.course_id == course_id, QuizAttempt.user_id == user_id)
        .order_by(QuizAttempt.created_at.desc())
    )
    return list(result.all())
