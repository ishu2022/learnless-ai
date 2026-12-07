"""Business logic for Phase 8: Real PostgreSQL-backed Learning Progress & Analytics."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.chat_message import ChatMessage
from app.models.course import Course
from app.models.flashcard import Flashcard
from app.models.quiz import Quiz, QuizAttempt, QuizQuestion
from app.models.summary import VideoSummary
from app.models.transcript import Transcript
from app.models.user import User
from app.models.video import Video, VideoStatus
from app.schemas.analytics import (
    AnalyticsOverviewResponse,
    CourseProgressItem,
    StudyActivityItem,
)
from app.schemas.study import QuizAttemptQuestionFeedback, QuizAttemptRead
from app.schemas.summary import ConceptItem, VideoSummaryRead

_READING_WPM = 200
_TIME_SAVED_METHOD = (
    "Calculated strictly for summarized videos with known YouTube durations: "
    "sum of max(0, video_duration_seconds - estimated_summary_read_seconds) at 200 words/min."
)


def _to_utc_date(dt: datetime | None) -> date | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC).date()
    return dt.astimezone(UTC).date()


def _compute_streak(active_dates: set[date]) -> int:
    if not active_dates:
        return 0
    today = datetime.now(UTC).date()
    cursor = today if today in active_dates else (today - timedelta(days=1))
    if cursor not in active_dates:
        return 0
    streak = 0
    while cursor in active_dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


async def get_analytics_overview(
    db: AsyncSession, user: User
) -> AnalyticsOverviewResponse:
    courses_res = await db.execute(
        select(Course)
        .where(Course.user_id == user.id)
        .order_by(Course.created_at.desc())
    )
    courses = list(courses_res.scalars().all())
    course_by_id = {c.id: c for c in courses}
    course_ids = list(course_by_id.keys())

    if not course_ids:
        return AnalyticsOverviewResponse(
            total_courses=0,
            total_videos=0,
            completed_videos=0,
            remaining_videos=0,
            videos_with_transcripts=0,
            videos_summarized=0,
            overall_completion_percentage=0.0,
            total_flashcards=0,
            flashcards_reviewed=0,
            flashcards_known=0,
            flashcards_need_revision=0,
            total_flashcard_reviews=0,
            total_quizzes=0,
            total_quiz_attempts=0,
            average_quiz_score=None,
            total_chat_messages=0,
            learning_streak_days=0,
            estimated_time_saved_minutes=0,
            time_saved_method=_TIME_SAVED_METHOD,
            course_progress=[],
            recent_activity=[],
            recent_notes=[],
            recent_quiz_attempts=[],
        )

    videos_res = await db.execute(
        select(Video).where(Video.course_id.in_(course_ids)).order_by(Video.position)
    )
    videos = list(videos_res.scalars().all())
    video_by_id = {v.id: v for v in videos}
    video_ids = list(video_by_id.keys())

    tx_video_ids: set = set()
    summaries: list[VideoSummary] = []
    if video_ids:
        tx_res = await db.execute(
            select(Transcript.video_id).where(Transcript.video_id.in_(video_ids))
        )
        tx_video_ids = set(tx_res.scalars().all())

        sum_res = await db.execute(
            select(VideoSummary)
            .where(VideoSummary.video_id.in_(video_ids))
            .order_by(VideoSummary.updated_at.desc())
        )
        summaries = list(sum_res.scalars().all())

    summary_by_vid = {s.video_id: s for s in summaries}

    fc_res = await db.execute(
        select(Flashcard).where(Flashcard.course_id.in_(course_ids))
    )
    flashcards = list(fc_res.scalars().all())

    quiz_res = await db.execute(
        select(Quiz).where(Quiz.course_id.in_(course_ids))
    )
    quizzes = list(quiz_res.scalars().all())
    quiz_by_id = {q.id: q for q in quizzes}
    quiz_ids = list(quiz_by_id.keys())

    questions_by_quiz: dict = {}
    attempts: list[QuizAttempt] = []
    if quiz_ids:
        q_res = await db.execute(
            select(QuizQuestion)
            .where(QuizQuestion.quiz_id.in_(quiz_ids))
            .order_by(QuizQuestion.position)
        )
        for q in q_res.scalars().all():
            questions_by_quiz.setdefault(q.quiz_id, []).append(q)

        att_res = await db.execute(
            select(QuizAttempt)
            .where(QuizAttempt.quiz_id.in_(quiz_ids), QuizAttempt.user_id == user.id)
            .order_by(QuizAttempt.created_at.desc())
        )
        attempts = list(att_res.scalars().all())

    chat_res = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.course_id.in_(course_ids), ChatMessage.user_id == user.id)
        .order_by(ChatMessage.created_at.desc())
    )
    chat_messages = list(chat_res.scalars().all())

    # Documented time-saved calculation strictly from summarized videos with durations
    time_saved_seconds = 0.0
    for vid_id, summ in summary_by_vid.items():
        video = video_by_id.get(vid_id)
        if video and video.duration_seconds and video.duration_seconds > 0:
            summary_words = len(
                f"{summ.short_summary} {summ.detailed_summary} {summ.structured_notes}".split()
            )
            read_seconds = (summary_words / _READING_WPM) * 60.0
            time_saved_seconds += max(0.0, video.duration_seconds - read_seconds)

    # Active dates for learning streak
    active_dates: set[date] = set()
    for c in courses:
        for d in (_to_utc_date(c.created_at), _to_utc_date(c.last_studied_at)):
            if d:
                active_dates.add(d)
    for v in videos:
        d = _to_utc_date(v.completed_at)
        if d:
            active_dates.add(d)
    for f in flashcards:
        d = _to_utc_date(f.last_reviewed_at)
        if d:
            active_dates.add(d)
    for a in attempts:
        d = _to_utc_date(a.created_at)
        if d:
            active_dates.add(d)
    for m in chat_messages:
        d = _to_utc_date(m.created_at)
        if d:
            active_dates.add(d)
    for s in summaries:
        d = _to_utc_date(s.created_at)
        if d:
            active_dates.add(d)

    # Course-wise progress breakdown
    course_progress: list[CourseProgressItem] = []
    for c in courses:
        c_videos = [v for v in videos if v.course_id == c.id]
        c_completed = sum(1 for v in c_videos if v.is_completed)
        c_total = len(c_videos)
        c_ready_tx = sum(
            1
            for v in c_videos
            if v.id in tx_video_ids or v.status == VideoStatus.READY.value
        )
        c_summarized = sum(1 for v in c_videos if v.id in summary_by_vid)
        c_fcs = [f for f in flashcards if f.course_id == c.id]
        c_fc_known = sum(1 for f in c_fcs if f.confidence == "known")
        c_quiz_ids = {q.id for q in quizzes if q.course_id == c.id}
        c_attempts = [a for a in attempts if a.quiz_id in c_quiz_ids]
        c_avg = (
            round(sum(a.percentage for a in c_attempts) / len(c_attempts), 1)
            if c_attempts
            else None
        )
        pct = round((c_completed / c_total) * 100.0, 1) if c_total > 0 else 0.0
        course_progress.append(
            CourseProgressItem(
                course_id=c.id,
                title=c.title,
                thumbnail_url=c.thumbnail_url,
                status=c.status,
                total_videos=c_total,
                completed_videos=c_completed,
                remaining_videos=max(0, c_total - c_completed),
                ready_transcripts=c_ready_tx,
                summarized_videos=c_summarized,
                flashcard_count=len(c_fcs),
                flashcards_known=c_fc_known,
                quiz_attempts_count=len(c_attempts),
                average_quiz_score=c_avg,
                completion_percentage=pct,
                last_studied_at=c.last_studied_at,
                updated_at=c.updated_at,
            )
        )

    # Activity feed (strictly from real records)
    activities: list[StudyActivityItem] = []
    for v in videos:
        if v.is_completed and v.completed_at is not None:
            c = course_by_id[v.course_id]
            activities.append(
                StudyActivityItem(
                    kind="video_completed",
                    title=f"Completed video: {v.title}",
                    course_id=c.id,
                    course_title=c.title,
                    timestamp=v.completed_at,
                )
            )
    for s in summaries[:10]:
        v = video_by_id.get(s.video_id)
        if v is not None:
            c = course_by_id[v.course_id]
            activities.append(
                StudyActivityItem(
                    kind="summary_generated",
                    title=f"Generated summary: {v.title}",
                    course_id=c.id,
                    course_title=c.title,
                    detail="AI" if s.generation_mode == "ai" else "Demo Extractive",
                    timestamp=s.updated_at,
                )
            )
    for a in attempts[:10]:
        q = quiz_by_id.get(a.quiz_id)
        if q is not None:
            c = course_by_id[q.course_id]
            activities.append(
                StudyActivityItem(
                    kind="quiz_attempt",
                    title=f"Scored {a.score}/{a.total_questions} ({a.percentage}%) on {q.title}",
                    course_id=c.id,
                    course_title=c.title,
                    timestamp=a.created_at,
                )
            )
    for f in flashcards:
        if f.last_reviewed_at is not None:
            c = course_by_id[f.course_id]
            activities.append(
                StudyActivityItem(
                    kind="flashcard_reviewed",
                    title=f"Reviewed flashcard ({f.confidence.replace('_', ' ')})",
                    course_id=c.id,
                    course_title=c.title,
                    detail=f.question[:80],
                    timestamp=f.last_reviewed_at,
                )
            )
    for c in courses[:10]:
        activities.append(
            StudyActivityItem(
                kind="course_created",
                title=f"Created course: {c.title}",
                course_id=c.id,
                course_title=c.title,
                timestamp=c.created_at,
            )
        )

    activities.sort(key=lambda item: item.timestamp, reverse=True)

    recent_notes: list[VideoSummaryRead] = []
    for s in summaries[:5]:
        v = video_by_id.get(s.video_id)
        if v is None:
            continue
        c = course_by_id[v.course_id]
        recent_notes.append(
            VideoSummaryRead(
                id=s.id,
                video_id=s.video_id,
                course_id=c.id,
                course_title=c.title,
                video_title=v.title,
                video_position=v.position,
                youtube_video_id=v.youtube_video_id,
                short_summary=s.short_summary,
                detailed_summary=s.detailed_summary,
                key_points=list(s.key_points or []),
                concepts=[ConceptItem(**item) for item in (s.concepts or [])],
                structured_notes=s.structured_notes,
                generation_mode=s.generation_mode,
                model_name=s.model_name,
                created_at=s.created_at,
                updated_at=s.updated_at,
            )
        )

    recent_attempts: list[QuizAttemptRead] = []
    for a in attempts[:5]:
        q = quiz_by_id.get(a.quiz_id)
        if q is None:
            continue
        q_map = {str(item.id): item for item in questions_by_quiz.get(q.id, [])}
        fb_list: list[QuizAttemptQuestionFeedback] = []
        for entry in a.answers or []:
            qq = q_map.get(str(entry.get("question_id")))
            if qq is None:
                continue
            fb_list.append(
                QuizAttemptQuestionFeedback(
                    question_id=qq.id,
                    position=qq.position,
                    question=qq.question,
                    options=list(qq.options),
                    selected_index=int(entry.get("selected_index", -1)),
                    correct_option_index=qq.correct_option_index,
                    is_correct=bool(entry.get("is_correct", False)),
                    explanation=qq.explanation,
                )
            )
        recent_attempts.append(
            QuizAttemptRead(
                id=a.id,
                quiz_id=a.quiz_id,
                quiz_title=q.title,
                score=a.score,
                total_questions=a.total_questions,
                percentage=a.percentage,
                feedback=fb_list,
                created_at=a.created_at,
            )
        )

    total_videos = len(videos)
    completed_videos = sum(1 for v in videos if v.is_completed)
    overall_pct = round((completed_videos / total_videos) * 100.0, 1) if total_videos > 0 else 0.0
    avg_quiz = (
        round(sum(a.percentage for a in attempts) / len(attempts), 1) if attempts else None
    )

    return AnalyticsOverviewResponse(
        total_courses=len(courses),
        total_videos=total_videos,
        completed_videos=completed_videos,
        remaining_videos=max(0, total_videos - completed_videos),
        videos_with_transcripts=len(tx_video_ids),
        videos_summarized=len(summary_by_vid),
        overall_completion_percentage=overall_pct,
        total_flashcards=len(flashcards),
        flashcards_reviewed=sum(1 for f in flashcards if f.review_count > 0),
        flashcards_known=sum(1 for f in flashcards if f.confidence == "known"),
        flashcards_need_revision=sum(1 for f in flashcards if f.confidence == "needs_review"),
        total_flashcard_reviews=sum(f.review_count for f in flashcards),
        total_quizzes=len(quizzes),
        total_quiz_attempts=len(attempts),
        average_quiz_score=avg_quiz,
        total_chat_messages=sum(1 for m in chat_messages if m.role == "user"),
        learning_streak_days=_compute_streak(active_dates),
        estimated_time_saved_minutes=int(round(time_saved_seconds / 60.0)),
        time_saved_method=_TIME_SAVED_METHOD,
        course_progress=course_progress,
        recent_activity=activities[:15],
        recent_notes=recent_notes,
        recent_quiz_attempts=recent_attempts,
    )
