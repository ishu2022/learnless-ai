"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/auth-provider";
import {
  addVideoToCourse,
  createCourse,
  deleteCourse,
  fetchCourse,
  importSingleVideo,
  listCourses,
  previewYouTube,
  renameCourse,
  updateVideoProgress,
} from "@/lib/api";

export function useCourses() {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["courses", user?.id],
    queryFn: () => authedCall((token) => listCourses(token)),
    enabled: accessToken !== null && user !== null,
    retry: false,
  });
}

export function useCourse(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["course", user?.id, courseId],
    queryFn: () => authedCall((token) => fetchCourse(token, courseId)),
    enabled: accessToken !== null && user !== null && Boolean(courseId),
    retry: false,
  });
}

export function usePreviewYouTube() {
  const { authedCall } = useAuth();
  return useMutation({
    mutationFn: (url: string) => authedCall((token) => previewYouTube(token, url)),
  });
}

export function useImportSingleVideo() {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ videoUrl, title }: { videoUrl: string; title?: string }) =>
      authedCall((token) => importSingleVideo(token, videoUrl, title)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useCreateCourse() {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (playlistUrl: string) =>
      authedCall((token) => createCourse(token, playlistUrl)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useAddVideoToCourse(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ videoUrl, title }: { videoUrl: string; title?: string }) =>
      authedCall((token) => addVideoToCourse(token, courseId, videoUrl, title)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useUpdateVideoProgress(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ videoId, isCompleted }: { videoId: string; isCompleted: boolean }) =>
      authedCall((token) => updateVideoProgress(token, courseId, videoId, isCompleted)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useRenameCourse(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (title: string) => authedCall((token) => renameCourse(token, courseId, title)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["course"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}

export function useDeleteCourse(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => authedCall((token) => deleteCourse(token, courseId)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["notes"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]),
  });
}
