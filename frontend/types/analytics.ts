import type { QuizAttempt, VideoSummary } from "@/types/course";

export interface CourseProgressItem {
  course_id: string;
  title: string;
  thumbnail_url: string | null;
  status: string;
  total_videos: number;
  completed_videos: number;
  remaining_videos: number;
  ready_transcripts: number;
  summarized_videos: number;
  flashcard_count: number;
  flashcards_known: number;
  quiz_attempts_count: number;
  average_quiz_score: number | null;
  completion_percentage: number;
  last_studied_at: string | null;
  updated_at: string;
}

export interface StudyActivityItem {
  kind:
    | "video_completed"
    | "summary_generated"
    | "quiz_attempt"
    | "flashcard_reviewed"
    | "course_created"
    | string;
  title: string;
  course_id: string;
  course_title: string;
  detail: string | null;
  timestamp: string;
}

export interface AnalyticsOverview {
  total_courses: number;
  total_videos: number;
  completed_videos: number;
  remaining_videos: number;
  videos_with_transcripts: number;
  videos_summarized: number;
  overall_completion_percentage: number;
  total_flashcards: number;
  flashcards_reviewed: number;
  flashcards_known: number;
  flashcards_need_revision: number;
  total_flashcard_reviews: number;
  total_quizzes: number;
  total_quiz_attempts: number;
  average_quiz_score: number | null;
  total_chat_messages: number;
  learning_streak_days: number;
  estimated_time_saved_minutes: number;
  time_saved_method: string;
  course_progress: CourseProgressItem[];
  recent_activity: StudyActivityItem[];
  recent_notes: VideoSummary[];
  recent_quiz_attempts: QuizAttempt[];
}
