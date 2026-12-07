import { API_V1 } from "@/lib/config";
import type { AnalyticsOverview } from "@/types/analytics";
import type {
  AccessTokenResponse,
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  User,
} from "@/types/auth";
import type {
  ChatAskResponse,
  ChatMessage,
  Course,
  CourseDetail,
  CourseSummaryBatchResponse,
  CourseTranscriptResult,
  Flashcard,
  Quiz,
  QuizAnswerSubmission,
  QuizAttempt,
  QuizzesOverview,
  Transcript,
  Video,
  VideoSummary,
  VideoTranscriptRetryResponse,
  YouTubePreview,
} from "@/types/course";
import type { ReadinessResponse } from "@/types/health";

/**
 * GET /health/ready answers 200 when every dependency is up and 503 when one is down.
 * Both carry the same JSON body, so both are valid results for the status page.
 */
export async function fetchReadiness(): Promise<ReadinessResponse> {
  const res = await fetch(`${API_V1}/health/ready`, { cache: "no-store" });
  if (res.status === 200 || res.status === 503) {
    return (await res.json()) as ReadinessResponse;
  }
  throw new Error(`Backend returned HTTP ${res.status}`);
}

/**
 * Error thrown for any failed backend call.
 * status 0 means the request never reached the server (backend down, network issue).
 * The backend always answers errors as {"error": {"code", "message", "details"}}.
 */
export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  accessToken?: string;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, accessToken } = options;

  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`${API_V1}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "network_error", "Could not reach the server. Please try again.");
  }

  if (!res.ok) {
    let code = `http_${res.status}`;
    let message = `Request failed (HTTP ${res.status})`;
    let details: unknown = null;
    try {
      const data = await res.json();
      if (data?.error) {
        code = data.error.code ?? code;
        message = data.error.message ?? message;
        details = data.error.details ?? null;
      }
    } catch {
      // Response had no JSON body; keep the generic message above.
    }
    throw new ApiError(res.status, code, message, details);
  }

  // 204 No Content (logout, delete course) has no body to parse.
  if (res.status === 204) return undefined as T;

  return (await res.json()) as T;
}

export function registerUser(payload: RegisterPayload): Promise<AuthResponse> {
  return request<AuthResponse>("/auth/register", { method: "POST", body: payload });
}

export function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  return request<AuthResponse>("/auth/login", { method: "POST", body: payload });
}

export function refreshAccessToken(refreshToken: string): Promise<AccessTokenResponse> {
  return request<AccessTokenResponse>("/auth/refresh", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
}

export function logoutUser(refreshToken: string): Promise<void> {
  return request<void>("/auth/logout", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
}

export function fetchCurrentUser(accessToken: string): Promise<User> {
  return request<User>("/auth/me", { accessToken });
}

export function updateProfile(accessToken: string, fullName: string): Promise<User> {
  return request<User>("/auth/me", {
    method: "PATCH",
    body: { full_name: fullName },
    accessToken,
  });
}

export function changePassword(
  accessToken: string,
  payload: { current_password: string; new_password: string },
): Promise<void> {
  return request<void>("/auth/change-password", {
    method: "POST",
    body: payload,
    accessToken,
  });
}

// ---- Courses & Single-Video Import ----

export function previewYouTube(accessToken: string, url: string): Promise<YouTubePreview> {
  return request<YouTubePreview>("/courses/preview-youtube", {
    method: "POST",
    body: { url },
    accessToken,
  });
}

export function importSingleVideo(
  accessToken: string,
  videoUrl: string,
  title?: string,
): Promise<CourseDetail> {
  return request<CourseDetail>("/courses/import-video", {
    method: "POST",
    body: { video_url: videoUrl, title: title || null },
    accessToken,
  });
}

export function addVideoToCourse(
  accessToken: string,
  courseId: string,
  videoUrl: string,
  title?: string,
): Promise<Video> {
  return request<Video>(`/courses/${courseId}/videos`, {
    method: "POST",
    body: { video_url: videoUrl, title: title || null },
    accessToken,
  });
}

export function updateVideoProgress(
  accessToken: string,
  courseId: string,
  videoId: string,
  isCompleted: boolean,
): Promise<Video> {
  return request<Video>(`/courses/${courseId}/videos/${videoId}/progress`, {
    method: "PATCH",
    body: { is_completed: isCompleted },
    accessToken,
  });
}

// Saves a playlist as a course. The backend asks YouTube, so this can take a moment.
export function createCourse(accessToken: string, playlistUrl: string): Promise<CourseDetail> {
  return request<CourseDetail>("/courses", {
    method: "POST",
    body: { playlist_url: playlistUrl },
    accessToken,
  });
}

// The user's courses, newest first (without their videos).
export function listCourses(accessToken: string): Promise<Course[]> {
  return request<Course[]>("/courses", { accessToken });
}

// One course with its videos in playlist order.
export function fetchCourse(accessToken: string, courseId: string): Promise<CourseDetail> {
  return request<CourseDetail>(`/courses/${courseId}`, { accessToken });
}

export function renameCourse(
  accessToken: string,
  courseId: string,
  title: string,
): Promise<Course> {
  return request<Course>(`/courses/${courseId}`, {
    method: "PATCH",
    body: { title },
    accessToken,
  });
}

export function deleteCourse(accessToken: string, courseId: string): Promise<void> {
  return request<void>(`/courses/${courseId}`, { method: "DELETE", accessToken });
}

// ---- Phase 4: Transcripts ----

export function extractCourseTranscripts(
  accessToken: string,
  courseId: string,
  force = false,
): Promise<CourseTranscriptResult> {
  return request<CourseTranscriptResult>(`/courses/${courseId}/transcripts/extract`, {
    method: "POST",
    body: { force },
    accessToken,
  });
}

export function fetchVideoTranscript(
  accessToken: string,
  courseId: string,
  videoId: string,
): Promise<Transcript> {
  return request<Transcript>(`/courses/${courseId}/videos/${videoId}/transcript`, {
    accessToken,
  });
}

export function retryVideoTranscript(
  accessToken: string,
  courseId: string,
  videoId: string,
): Promise<VideoTranscriptRetryResponse> {
  return request<VideoTranscriptRetryResponse>(
    `/courses/${courseId}/videos/${videoId}/transcript/retry`,
    { method: "POST", accessToken },
  );
}

export function saveManualTranscript(
  accessToken: string,
  courseId: string,
  videoId: string,
  fullText: string,
  language = "en",
): Promise<VideoTranscriptRetryResponse> {
  return request<VideoTranscriptRetryResponse>(
    `/courses/${courseId}/videos/${videoId}/transcript`,
    {
      method: "PUT",
      body: { full_text: fullText, language },
      accessToken,
    },
  );
}

// ---- Phase 5: Summaries ----

export function listCourseSummaries(
  accessToken: string,
  courseId: string,
): Promise<VideoSummary[]> {
  return request<VideoSummary[]>(`/courses/${courseId}/summaries`, { accessToken });
}

export function generateCourseSummaries(
  accessToken: string,
  courseId: string,
  force = false,
): Promise<CourseSummaryBatchResponse> {
  return request<CourseSummaryBatchResponse>(`/courses/${courseId}/summaries/generate`, {
    method: "POST",
    body: { force },
    accessToken,
  });
}

export function generateVideoSummary(
  accessToken: string,
  courseId: string,
  videoId: string,
  force = false,
): Promise<VideoSummary> {
  return request<VideoSummary>(`/courses/${courseId}/videos/${videoId}/summary`, {
    method: "POST",
    body: { force },
    accessToken,
  });
}

export function updateVideoSummary(
  accessToken: string,
  courseId: string,
  videoId: string,
  payload: { short_summary?: string; structured_notes?: string },
): Promise<VideoSummary> {
  return request<VideoSummary>(`/courses/${courseId}/videos/${videoId}/summary`, {
    method: "PATCH",
    body: payload,
    accessToken,
  });
}

export function deleteVideoSummary(
  accessToken: string,
  courseId: string,
  videoId: string,
): Promise<void> {
  return request<void>(`/courses/${courseId}/videos/${videoId}/summary`, {
    method: "DELETE",
    accessToken,
  });
}

export function listMyNotes(accessToken: string): Promise<VideoSummary[]> {
  return request<VideoSummary[]>("/notes", { accessToken });
}

// ---- Phase 6: Flashcards & Quizzes ----

export function listFlashcards(accessToken: string, courseId: string): Promise<Flashcard[]> {
  return request<Flashcard[]>(`/courses/${courseId}/flashcards`, { accessToken });
}

export function generateFlashcards(
  accessToken: string,
  courseId: string,
  options: { count?: number; video_id?: string | null; replace?: boolean } = {},
): Promise<Flashcard[]> {
  return request<Flashcard[]>(`/courses/${courseId}/flashcards/generate`, {
    method: "POST",
    body: options,
    accessToken,
  });
}

export function reviewFlashcard(
  accessToken: string,
  courseId: string,
  flashcardId: string,
  confidence: "known" | "needs_review",
): Promise<Flashcard> {
  return request<Flashcard>(`/courses/${courseId}/flashcards/${flashcardId}/review`, {
    method: "PATCH",
    body: { confidence },
    accessToken,
  });
}

export function listQuizzesOverview(
  accessToken: string,
  courseId: string,
): Promise<QuizzesOverview> {
  return request<QuizzesOverview>(`/courses/${courseId}/quizzes`, { accessToken });
}

export function generateQuiz(
  accessToken: string,
  courseId: string,
  options: { num_questions?: number; video_id?: string | null; title?: string | null } = {},
): Promise<Quiz> {
  return request<Quiz>(`/courses/${courseId}/quizzes/generate`, {
    method: "POST",
    body: options,
    accessToken,
  });
}

export function submitQuizAttempt(
  accessToken: string,
  courseId: string,
  quizId: string,
  answers: QuizAnswerSubmission[],
): Promise<QuizAttempt> {
  return request<QuizAttempt>(`/courses/${courseId}/quizzes/${quizId}/attempts`, {
    method: "POST",
    body: { answers },
    accessToken,
  });
}

// ---- Phase 7: AI Course Assistant ----

export function listChatHistory(accessToken: string, courseId: string): Promise<ChatMessage[]> {
  return request<ChatMessage[]>(`/courses/${courseId}/chat`, { accessToken });
}

export function askCourseAssistant(
  accessToken: string,
  courseId: string,
  message: string,
  videoId?: string | null,
): Promise<ChatAskResponse> {
  return request<ChatAskResponse>(`/courses/${courseId}/chat`, {
    method: "POST",
    body: { message, video_id: videoId ?? null },
    accessToken,
  });
}

export function clearChatHistory(accessToken: string, courseId: string): Promise<void> {
  return request<void>(`/courses/${courseId}/chat`, { method: "DELETE", accessToken });
}

// ---- Phase 8: Progress & Analytics ----

export function fetchAnalyticsOverview(accessToken: string): Promise<AnalyticsOverview> {
  return request<AnalyticsOverview>("/analytics/overview", { accessToken });
}