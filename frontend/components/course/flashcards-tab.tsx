"use client";

import { ChevronLeft, ChevronRight, Eye, EyeOff, Layers } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFlashcards, useGenerateFlashcards } from "@/hooks/use-course-learning";
import type { CourseDetail } from "@/types/course";

export function FlashcardsTab({
  course,
  onGoToTranscripts,
}: {
  course: CourseDetail;
  onGoToTranscripts: () => void;
}) {
  const { data: cards, isLoading, error, refetch } = useFlashcards(course.id);
  const generateMutation = useGenerateFlashcards(course.id);

  const [count, setCount] = useState(10);
  const [selectedVideoId, setSelectedVideoId] = useState<string>("all");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [showList, setShowList] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const readyVideos = [...course.videos]
    .filter((v) => v.has_transcript || v.status === "ready")
    .sort((a, b) => a.position - b.position);

  useEffect(() => {
    setRevealed(false);
  }, [currentIndex, cards?.length]);

  useEffect(() => {
    if (cards && currentIndex >= cards.length && cards.length > 0) {
      setCurrentIndex(0);
    }
  }, [cards, currentIndex]);

  async function handleGenerate() {
    setActionError(null);
    try {
      await generateMutation.mutateAsync({
        count,
        video_id: selectedVideoId === "all" ? null : selectedVideoId,
        replace: true,
      });
      setCurrentIndex(0);
      setRevealed(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not generate flashcards.");
    }
  }

  const activeCard = cards && cards.length > 0 ? cards[currentIndex] ?? cards[0] : null;

  return (
    <section className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              Flashcards
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Study Q&amp;A flashcards generated strictly from your course content.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Flashcard count"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              disabled={generateMutation.isPending}
              className="rounded-md border border-border bg-background px-2.5 py-2 text-sm"
            >
              <option value={5}>5 cards</option>
              <option value={10}>10 cards</option>
              <option value={15}>15 cards</option>
            </select>

            <select
              aria-label="Video source"
              value={selectedVideoId}
              onChange={(e) => setSelectedVideoId(e.target.value)}
              disabled={generateMutation.isPending || readyVideos.length === 0}
              className="max-w-[200px] rounded-md border border-border bg-background px-2.5 py-2 text-sm"
            >
              <option value="all">All ready videos</option>
              {readyVideos.map((v) => (
                <option key={v.id} value={v.id}>
                  #{v.position + 1} {v.title}
                </option>
              ))}
            </select>

            <Button
              onClick={handleGenerate}
              disabled={generateMutation.isPending || readyVideos.length === 0}
            >
              {generateMutation.isPending
                ? "Generating…"
                : cards && cards.length > 0
                  ? "Regenerate Flashcards"
                  : "Generate Flashcards"}
            </Button>
          </div>
        </CardHeader>
        {actionError && (
          <CardContent>
            <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {actionError}
            </p>
          </CardContent>
        )}
      </Card>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading flashcards…</p>
      ) : error ? (
        <div role="alert" className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
          <p>{error instanceof Error ? error.message : "Could not load flashcards."}</p>
          <Button variant="outline" className="mt-2" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : readyVideos.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 pt-5 text-sm text-muted-foreground">
            <p>Extract at least one video transcript first to generate flashcards.</p>
            <Button variant="outline" onClick={onGoToTranscripts}>
              Go to Transcripts
            </Button>
          </CardContent>
        </Card>
      ) : !activeCard || !cards ? (
        <Card>
          <CardContent className="pt-5 text-sm text-muted-foreground">
            No flashcards yet. Click <strong>Generate Flashcards</strong> above to create a study
            deck from this course.
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="border-2 border-border">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="muted">
                  Card {currentIndex + 1} of {cards.length}
                </Badge>
                {activeCard.topic && <Badge variant="muted">{activeCard.topic}</Badge>}
                <Badge variant={activeCard.generation_mode === "demo" ? "muted" : "success"}>
                  {activeCard.generation_mode === "demo" ? "Demo Mode" : "AI Generated"}
                </Badge>
              </div>
              {activeCard.video_title && (
                <span className="text-xs text-muted-foreground">
                  Source: {activeCard.video_title}
                </span>
              )}
            </CardHeader>

            <CardContent className="flex flex-col gap-5 pt-2">
              <div
                onClick={() => setRevealed((prev) => !prev)}
                className="flex min-h-[180px] cursor-pointer flex-col justify-center rounded-lg border border-border bg-muted/30 p-6 transition-colors hover:bg-muted/50"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Question
                </p>
                <p className="mt-2 text-lg font-medium leading-relaxed">{activeCard.question}</p>

                {revealed && (
                  <div className="mt-5 border-t border-border pt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-success">
                      Answer
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed">{activeCard.answer}</p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  disabled={currentIndex === 0}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>

                <Button
                  variant={revealed ? "outline" : "primary"}
                  className="gap-2"
                  onClick={() => setRevealed((prev) => !prev)}
                >
                  {revealed ? (
                    <>
                      <EyeOff className="h-4 w-4" />
                      Hide Answer
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4" />
                      Reveal Answer
                    </>
                  )}
                </Button>

                <Button
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setCurrentIndex((i) => Math.min(cards.length - 1, i + 1))}
                  disabled={currentIndex >= cards.length - 1}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              className="text-xs"
              onClick={() => setShowList((prev) => !prev)}
            >
              {showList ? "Hide all cards" : `View all ${cards.length} flashcards`}
            </Button>
          </div>

          {showList && (
            <Card>
              <CardContent className="pt-3">
                <ul className="divide-y divide-border">
                  {cards.map((card, idx) => (
                    <li key={card.id} className="py-3 text-sm">
                      <button
                        type="button"
                        onClick={() => setCurrentIndex(idx)}
                        className="text-left font-medium hover:text-primary"
                      >
                        {idx + 1}. {card.question}
                      </button>
                      <p className="mt-1 text-muted-foreground">{card.answer}</p>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </section>
  );
}
