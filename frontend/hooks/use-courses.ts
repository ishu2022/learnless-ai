"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/auth-provider";
import { createCourse, deleteCourse, fetchCourse, listCourses, renameCourse } from "@/lib/api";

// Every request goes through authedCall: if the access token has expired, it gets a
// new one once and retries once. If the session is really over, the user is sent to login.

// The user's id is part of the cache key, so one user's courses can never be
// shown to another user who signs in later in the same browser tab.
export function useCourses() {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["courses", user?.id],
    queryFn: () => authedCall((token) => listCourses(token)),
    enabled: accessToken !== null && user !== null,
    retry: false,
  });
}

// One course with its videos.
export function useCourse(courseId: string) {
  const { accessToken, user, authedCall } = useAuth();
  return useQuery({
    queryKey: ["course", user?.id, courseId],
    queryFn: () => authedCall((token) => fetchCourse(token, courseId)),
    enabled: accessToken !== null && user !== null,
    retry: false,
  });
}

export function useCreateCourse() {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (playlistUrl: string) =>
      authedCall((token) => createCourse(token, playlistUrl)),
    // Reload the course list so the new course appears.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["courses"] }),
  });
}

export function useRenameCourse(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (title: string) => authedCall((token) => renameCourse(token, courseId, title)),
    // Reload both the list and the open course so the new title shows everywhere.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["courses"] }),
        queryClient.invalidateQueries({ queryKey: ["course"] }),
      ]),
  });
}

export function useDeleteCourse(courseId: string) {
  const { authedCall } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => authedCall((token) => deleteCourse(token, courseId)),
    // Mark the list as out of date; the dashboard reloads it when it opens.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["courses"] }),
  });
}