"use client";

import { useRouter } from "next/navigation";

import { FlashcardsTab } from "@/components/course/flashcards-tab";
import { HubCourseWorkspace } from "@/components/course/hub-course-picker";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";

export default function FlashcardsHubPage() {
  const router = useRouter();

  return (
    <RequireAuth>
      <AppShell title="Flashcards">
        <HubCourseWorkspace
          emptyTitle="No flashcard decks yet"
          emptyDescription="Import a YouTube video or playlist and extract its transcript to generate active-recall flashcards."
        >
          {(course) => (
            <FlashcardsTab
              course={course}
              onGoToTranscripts={() => router.push(`/courses/${course.id}?tab=transcripts`)}
            />
          )}
        </HubCourseWorkspace>
      </AppShell>
    </RequireAuth>
  );
}
