"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/auth-provider";
import {
  askCourseAssistant,
  clearChatHistory,
  extractCourseTranscripts,
  fetchVideoTranscript,
  generateCourseSummaries,
  generateFlashcards,
  generateQuiz,
  generateVideoSummary,
  listChatHistory,
  listCourseSummaries,
  listFlashcards,
  listQuizzesOverview,
  retryVideoTranscript,
  submitQuizAttempt,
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
      ]),
  });
}

export function useVideoTranscript(courseId: string, videoId: string, enabled: boolean) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["transcript", courseId, videoId, user?.id],
    queryFn: () => authedCall((token) => fetchVideoTranscript(token, courseId, videoId)),
    enabled: enabled && accessToken !== null && user !== null,
    retry: false,
  });
}

export function useCourseSummaries(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["summaries", courseId, user?.id],
    queryFn: () => authedCall((token) => listCourseSummaries(token, courseId)),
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
      ]),
  });
}

export function useFlashcards(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["flashcards", courseId, user?.id],
    queryFn: () => authedCall((token) => listFlashcards(token, courseId)),
    enabled: accessToken !== null && user !== null,
    retry: false,
  });
}

export function useGenerateFlashcards(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (options: { count?: number; video_id?: string | null; replace?: boolean }) =>
      authedCall((token) => generateFlashcards(token, courseId, options)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["flashcards", courseId] }),
  });
}

export function useQuizzesOverview(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["quizzes", courseId, user?.id],
    queryFn: () => authedCall((token) => listQuizzesOverview(token, courseId)),
    enabled: accessToken !== null && user !== null,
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["quizzes", courseId] }),
  });
}

export function useSubmitQuizAttempt(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ quizId, answers }: { quizId: string; answers: QuizAnswerSubmission[] }) =>
      authedCall((token) => submitQuizAttempt(token, courseId, quizId, answers)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["quizzes", courseId] }),
  });
}

export function useChatHistory(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["chat", courseId, user?.id],
    queryFn: () => authedCall((token) => listChatHistory(token, courseId)),
    enabled: accessToken !== null && user !== null,
    retry: false,
  });
}

export function useAskCourseAssistant(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (message: string) =>
      authedCall((token) => askCourseAssistant(token, courseId, message)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["chat", courseId] }),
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
