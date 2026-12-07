"use client";

import { useRouter } from "next/navigation";

import { HubCourseWorkspace } from "@/components/course/hub-course-picker";
import { QuizzesTab } from "@/components/course/quizzes-tab";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";

export default function QuizzesHubPage() {
  const router = useRouter();

  return (
    <RequireAuth>
      <AppShell title="Quizzes">
        <HubCourseWorkspace
          emptyTitle="No quizzes yet"
          emptyDescription="Import a YouTube lecture or playlist first to generate and attempt practice quizzes."
        >
          {(course) => (
            <QuizzesTab
              course={course}
              onGoToTranscripts={() => router.push(`/courses/${course.id}?tab=transcripts`)}
            />
          )}
        </HubCourseWorkspace>
      </AppShell>
    </RequireAuth>
  );
}
