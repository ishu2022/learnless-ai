// Mirrors the backend's course schemas (backend/app/schemas/course.py).

export interface Video {
  id: string;
  position: number; // 0-based position in the playlist
  youtube_video_id: string;
  title: string;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  status: string; // pending | processing | ready | no_transcript | rate_limited | failed | unavailable
  transcript_error: string | null;
  last_error_code: string | null;
  has_transcript: boolean;
  has_summary: boolean;
  retry_count: number;
  max_retries: number;
  next_retry_at: string | null;
  can_retry: boolean;
  retry_blocked_reason: string | null;
  is_completed: boolean;
  completed_at: string | null;
}

export interface YouTubePreview {
  kind: "video" | "playlist";
  youtube_id: string;
  canonical_url: string;
  title: string;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  video_count: number;
}

export interface Course {
  id: string;
  title: string;
  playlist_id: string;
  playlist_url: string;
  thumbnail_url: string | null;
  status: string; // pending | processing | ready | partial | failed
  status_message: string | null;
  extraction_cooldown_until: string | null;
  last_studied_at: string | null;
  total_videos: number;
  completed_videos: number;
  ready_transcripts: number;
  summarized_videos: number;
  completion_percentage: number;
  created_at: string; // ISO date text
  updated_at: string;
}

// One course with its videos, in playlist order.
export interface CourseDetail extends Course {
  videos: Video[];
}

// ---- Phase 4: Transcripts ----

export interface TranscriptSegment {
  text: string;
  start: number;
  duration: number;
}

export interface Transcript {
  id: string;
  video_id: string;
  language: string | null;
  is_auto_generated: boolean;
  full_text: string;
  segments: TranscriptSegment[];
  word_count: number;
  created_at: string;
  updated_at: string;
}

export interface CourseTranscriptResult {
  course_id: string;
  course_status: string;
  status_message: string | null;
  processed_count: number;
  ready_count: number;
  no_transcript_count: number;
  rate_limited_count: number;
  failed_count: number;
  unavailable_count: number;
  rate_limited: boolean;
  extraction_cooldown_until: string | null;
  videos: Video[];
}

export interface VideoTranscriptRetryResponse {
  video: Video;
  transcript: Transcript | null;
  extraction_cooldown_until: string | null;
}

// ---- Phase 5: Summaries ----

export interface ConceptItem {
  term: string;
  definition: string;
}

export interface VideoSummary {
  id: string;
  video_id: string;
  course_id: string | null;
  course_title: string | null;
  video_title: string | null;
  video_position: number | null;
  youtube_video_id: string | null;
  short_summary: string;
  detailed_summary: string;
  key_points: string[];
  concepts: ConceptItem[];
  structured_notes: string;
  generation_mode: string; // "ai" | "demo"
  model_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface CourseSummaryBatchResponse {
  generated_count: number;
  skipped_count: number;
  failed_count: number;
  errors: string[];
  summaries: VideoSummary[];
}

// ---- Phase 6: Flashcards & Quizzes ----

export interface Flashcard {
  id: string;
  course_id: string;
  video_id: string | null;
  video_title: string | null;
  position: number;
  question: string;
  answer: string;
  topic: string | null;
  generation_mode: string;
  confidence: "unreviewed" | "known" | "needs_review" | string;
  review_count: number;
  last_reviewed_at: string | null;
  created_at: string;
}

export interface QuizQuestionPublic {
  id: string;
  quiz_id: string;
  video_id: string | null;
  video_title: string | null;
  position: number;
  question: string;
  options: string[];
}

export interface Quiz {
  id: string;
  course_id: string;
  title: string;
  generation_mode: string;
  question_count: number;
  questions: QuizQuestionPublic[];
  created_at: string;
}

export interface QuizAnswerSubmission {
  question_id: string;
  selected_index: number;
}

export interface QuizAttemptQuestionFeedback {
  question_id: string;
  position: number;
  question: string;
  options: string[];
  selected_index: number;
  correct_option_index: number;
  is_correct: boolean;
  explanation: string;
}

export interface QuizAttempt {
  id: string;
  quiz_id: string;
  quiz_title: string;
  score: number;
  total_questions: number;
  percentage: number;
  feedback: QuizAttemptQuestionFeedback[];
  created_at: string;
}

export interface QuizzesOverview {
  quizzes: Quiz[];
  attempts: QuizAttempt[];
}

// ---- Phase 7: AI Course Assistant ----

export interface ChatSource {
  video_id: string;
  video_title: string;
  youtube_video_id: string;
  position: number;
  start_seconds: number | null;
  source_type: string;
  excerpt: string;
}

export interface ChatMessage {
  id: string;
  course_id: string;
  role: "user" | "assistant";
  content: string;
  sources: ChatSource[];
  answered_from_course: boolean;
  generation_mode: string | null;
  created_at: string;
}

export interface ChatAskResponse {
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}