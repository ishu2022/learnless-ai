"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/auth-provider";
import {
  askCourseAssistant,
  changePassword,
  clearChatHistory,
  deleteVideoSummary,
  extractCourseTranscripts,
  fetchAnalyticsOverview,
  fetchVideoTranscript,
  generateCourseSummaries,
  generateFlashcards,
  generateQuiz,
  generateVideoSummary,
  listChatHistory,
  listCourseSummaries,
  listFlashcards,
  listMyNotes,
  listQuizzesOverview,
  retryVideoTranscript,
  reviewFlashcard,
  saveManualTranscript,
  submitQuizAttempt,
  updateProfile,
  updateVideoSummary,
} from "@/lib/api";
import type { QuizAnswerSubmission } from "@/types/course";

export function useExtractTranscripts(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (force: boolean = false) =>
      authedCall((token) => extractCourseTranscripts(token, courseId, force)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["transcript"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useRetryTranscript(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (videoId: string) =>
      authedCall((token) => retryVideoTranscript(token, courseId, videoId)),
    onSuccess: (_data, videoId) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["transcript", courseId, videoId] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useSaveManualTranscript(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      videoId,
      fullText,
      language = "en",
    }: {
      videoId: string;
      fullText: string;
      language?: string;
    }) => authedCall((token) => saveManualTranscript(token, courseId, videoId, fullText, language)),
    onSuccess: (_data, vars) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["transcript", courseId, vars.videoId] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useVideoTranscript(courseId: string, videoId: string, enabled: boolean) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["transcript", courseId, videoId, user?.id],
    queryFn: () => authedCall((token) => fetchVideoTranscript(token, courseId, videoId)),
    enabled: enabled && accessToken !== null && user !== null && Boolean(videoId),
    retry: false,
  });
}

export function useCourseSummaries(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["summaries", courseId, user?.id],
    queryFn: () => authedCall((token) => listCourseSummaries(token, courseId)),
    enabled: accessToken !== null && user !== null && Boolean(courseId),
    retry: false,
  });
}

export function useMyNotes() {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["notes", user?.id],
    queryFn: () => authedCall((token) => listMyNotes(token)),
    enabled: accessToken !== null && user !== null,
    retry: false,
  });
}

export function useGenerateCourseSummaries(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (force: boolean = false) =>
      authedCall((token) => generateCourseSummaries(token, courseId, force)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["summaries", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["notes"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useGenerateVideoSummary(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ videoId, force = false }: { videoId: string; force?: boolean }) =>
      authedCall((token) => generateVideoSummary(token, courseId, videoId, force)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["summaries", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["notes"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useUpdateVideoSummary(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      videoId,
      short_summary,
      structured_notes,
    }: {
      videoId: string;
      short_summary?: string;
      structured_notes?: string;
    }) =>
      authedCall((token) =>
        updateVideoSummary(token, courseId, videoId, { short_summary, structured_notes }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["summaries", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["notes"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useDeleteVideoSummary(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (videoId: string) =>
      authedCall((token) => deleteVideoSummary(token, courseId, videoId)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["summaries", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["notes"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useFlashcards(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["flashcards", courseId, user?.id],
    queryFn: () => authedCall((token) => listFlashcards(token, courseId)),
    enabled: accessToken !== null && user !== null && Boolean(courseId),
    retry: false,
  });
}

export function useGenerateFlashcards(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (options: { count?: number; video_id?: string | null; replace?: boolean }) =>
      authedCall((token) => generateFlashcards(token, courseId, options)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["flashcards", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useReviewFlashcard(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      flashcardId,
      confidence,
    }: {
      flashcardId: string;
      confidence: "known" | "needs_review";
    }) => authedCall((token) => reviewFlashcard(token, courseId, flashcardId, confidence)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["flashcards", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useQuizzesOverview(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["quizzes", courseId, user?.id],
    queryFn: () => authedCall((token) => listQuizzesOverview(token, courseId)),
    enabled: accessToken !== null && user !== null && Boolean(courseId),
    retry: false,
  });
}

export function useGenerateQuiz(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (options: {
      num_questions?: number;
      video_id?: string | null;
      title?: string | null;
    }) => authedCall((token) => generateQuiz(token, courseId, options)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["quizzes", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useSubmitQuizAttempt(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ quizId, answers }: { quizId: string; answers: QuizAnswerSubmission[] }) =>
      authedCall((token) => submitQuizAttempt(token, courseId, quizId, answers)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["quizzes", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useChatHistory(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["chat", courseId, user?.id],
    queryFn: () => authedCall((token) => listChatHistory(token, courseId)),
    enabled: accessToken !== null && user !== null && Boolean(courseId),
    retry: false,
  });
}

export function useAskCourseAssistant(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ message, videoId }: { message: string; videoId?: string | null }) =>
      authedCall((token) => askCourseAssistant(token, courseId, message, videoId)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chat", courseId] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useClearChatHistory(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => authedCall((token) => clearChatHistory(token, courseId)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["chat", courseId] }),
  });
}

export function useAnalyticsOverview() {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["analytics", user?.id],
    queryFn: () => authedCall((token) => fetchAnalyticsOverview(token)),
    enabled: accessToken !== null && user !== null,
    retry: false,
  });
}

export function useUpdateProfile() {
  const { authedCall, updateLocalUser } = useAuth();
  return useMutation({
    mutationFn: (fullName: string) => authedCall((token) => updateProfile(token, fullName)),
    onSuccess: (updatedUser) => updateLocalUser(updatedUser),
  });
}

export function useChangePassword() {
  const { authedCall } = useAuth();
  return useMutation({
    mutationFn: (payload: { current_password: string; new_password: string }) =>
      authedCall((token) => changePassword(token, payload)),
  });
}
