"use client";

import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Layers,
  RotateCcw,
  Shuffle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  useFlashcards,
  useGenerateFlashcards,
  useReviewFlashcard,
} from "@/hooks/use-course-learning";
import type { CourseDetail, Flashcard } from "@/types/course";

export function FlashcardsTab({
  course,
  defaultVideoId,
  onGoToTranscripts,
}: {
  course: CourseDetail;
  defaultVideoId?: string;
  onGoToTranscripts: () => void;
}) {
  const { showToast } = useToast();
  const { data: cards, isLoading, error, refetch } = useFlashcards(course.id);
  const generateMutation = useGenerateFlashcards(course.id);
  const reviewMutation = useReviewFlashcard(course.id);

  const [count, setCount] = useState(10);
  const [selectedVideoId, setSelectedVideoId] = useState<string>(defaultVideoId ?? "all");
  const [reviewFilter, setReviewFilter] = useState<"all" | "needs_review" | "unreviewed">("all");
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [showList, setShowList] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const readyVideos = [...course.videos]
    .filter((v) => v.has_transcript || v.status === "ready")
    .sort((a, b) => a.position - b.position);

  const filteredCards: Flashcard[] = useMemo(() => {
    const base = cards ?? [];
    const byVideo = defaultVideoId
      ? base.filter((c) => c.video_id === defaultVideoId || !c.video_id)
      : base;
    const byConfidence =
      reviewFilter === "all"
        ? byVideo
        : byVideo.filter((c) => c.confidence === reviewFilter);

    if (!shuffledOrder) return byConfidence;
    const orderMap = new Map(shuffledOrder.map((id, idx) => [id, idx]));
    return [...byConfidence].sort(
      (a, b) => (orderMap.get(a.id) ?? 9999) - (orderMap.get(b.id) ?? 9999),
    );
  }, [cards, defaultVideoId, reviewFilter, shuffledOrder]);

  useEffect(() => {
    setRevealed(false);
  }, [currentIndex, filteredCards.length, reviewFilter]);

  useEffect(() => {
    if (currentIndex >= filteredCards.length && filteredCards.length > 0) {
      setCurrentIndex(0);
    }
  }, [filteredCards.length, currentIndex]);

  async function handleGenerate() {
    setActionError(null);
    try {
      await generateMutation.mutateAsync({
        count,
        video_id: selectedVideoId === "all" ? null : selectedVideoId,
        replace: true,
      });
      setShuffledOrder(null);
      setCurrentIndex(0);
      setRevealed(false);
      showToast("Flashcards generated from course content.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not generate flashcards.");
    }
  }

  function handleShuffle() {
    const ids = filteredCards.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrder(ids);
    setCurrentIndex(0);
    setRevealed(false);
    showToast("Deck shuffled.");
  }

  async function handleMark(confidence: "known" | "needs_review") {
    if (!activeCard) return;
    try {
      await reviewMutation.mutateAsync({ flashcardId: activeCard.id, confidence });
      showToast(
        confidence === "known" ? "Marked as Known." : "Marked for Revision.",
      );
      if (currentIndex < filteredCards.length - 1) {
        setCurrentIndex((i) => i + 1);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save review.");
    }
  }

  const totalCount = (cards ?? []).length;
  const knownCount = (cards ?? []).filter((c) => c.confidence === "known").length;
  const needsReviewCount = (cards ?? []).filter((c) => c.confidence === "needs_review").length;
  const activeCard =
    filteredCards.length > 0 ? filteredCards[currentIndex] ?? filteredCards[0] : null;
  const deckProgress =
    filteredCards.length > 0 ? ((currentIndex + 1) / filteredCards.length) * 100 : 0;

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
              {totalCount > 0
                ? `${knownCount} known · ${needsReviewCount} need revision · ${totalCount} total`
                : "Study Q&A flashcards generated strictly from your course content."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Flashcard count"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              disabled={generateMutation.isPending}
              className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
            >
              <option value={5}>5 cards</option>
              <option value={10}>10 cards</option>
              <option value={15}>15 cards</option>
            </select>

            {!defaultVideoId && (
              <select
                aria-label="Video source"
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                disabled={generateMutation.isPending || readyVideos.length === 0}
                className="h-9 max-w-[200px] rounded-md border border-border bg-background px-2.5 text-sm"
              >
                <option value="all">All ready videos</option>
                {readyVideos.map((v) => (
                  <option key={v.id} value={v.id}>
                    #{v.position + 1} {v.title}
                  </option>
                ))}
              </select>
            )}

            <Button
              onClick={handleGenerate}
              disabled={generateMutation.isPending || readyVideos.length === 0}
            >
              {generateMutation.isPending
                ? "Generating…"
                : totalCount > 0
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
        <Skeleton className="h-64 w-full" />
      ) : error ? (
        <div role="alert" className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
          <p>{error instanceof Error ? error.message : "Could not load flashcards."}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : readyVideos.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No transcripts ready yet"
          description="Extract at least one usable video transcript first to generate grounded flashcards."
          action={
            <Button variant="outline" onClick={onGoToTranscripts}>
              Go to Transcript
            </Button>
          }
        />
      ) : totalCount === 0 ? (
        <EmptyState
          icon={Layers}
          title="No flashcards generated yet"
          description="Click Generate Flashcards above to create a study deck from this course."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: `All (${totalCount})` },
                  { id: "needs_review", label: `Need Revision (${needsReviewCount})` },
                  {
                    id: "unreviewed",
                    label: `Unreviewed (${totalCount - knownCount - needsReviewCount})`,
                  },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  size="sm"
                  variant={reviewFilter === tab.id ? "blue" : "outline"}
                  onClick={() => {
                    setReviewFilter(tab.id);
                    setCurrentIndex(0);
                  }}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
            {filteredCards.length > 1 && (
              <Button variant="outline" size="sm" onClick={handleShuffle}>
                <Shuffle className="h-3.5 w-3.5" />
                Shuffle
              </Button>
            )}
          </div>

          {!activeCard ? (
            <EmptyState
              icon={CheckCircle2}
              title="No cards in this filter"
              description="Switch back to All cards or mark cards for revision."
              action={
                <Button variant="outline" size="sm" onClick={() => setReviewFilter("all")}>
                  Show all cards
                </Button>
              }
            />
          ) : (
            <Card className="border-2 border-[#C5DEFC] bg-white dark:border-border dark:bg-card">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="primary">
                    Card {currentIndex + 1} of {filteredCards.length}
                  </Badge>
                  {activeCard.topic && <Badge variant="lavender">{activeCard.topic}</Badge>}
                  <Badge variant={activeCard.generation_mode === "demo" ? "warning" : "success"}>
                    {activeCard.generation_mode === "demo" ? "Demo Mode" : "AI Generated"}
                  </Badge>
                  {activeCard.confidence === "known" && (
                    <Badge variant="success">Known</Badge>
                  )}
                  {activeCard.confidence === "needs_review" && (
                    <Badge variant="orange">Needs Revision</Badge>
                  )}
                </div>
                {activeCard.video_title && (
                  <span className="text-xs text-muted-foreground">
                    Source: {activeCard.video_title}
                  </span>
                )}
              </CardHeader>

              <CardContent className="flex flex-col gap-4 pt-2">
                <ProgressBar value={deckProgress} />

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setRevealed((prev) => !prev)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setRevealed((prev) => !prev);
                    }
                  }}
                  className="flex min-h-[210px] cursor-pointer flex-col justify-center rounded-xl border-2 border-[#B9D5F8] bg-[#F3F8FF] p-6 transition-colors hover:border-[#2463A6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary dark:border-border dark:bg-surface-blue"
                >
                  <p className="text-xs font-bold uppercase tracking-wide text-[#2463A6] dark:text-primary">
                    Question (click card to flip)
                  </p>
                  <p className="mt-2 text-lg font-semibold leading-relaxed text-brand-deep">
                    {activeCard.question}
                  </p>

                  {revealed && (
                    <div className="mt-5 rounded-lg border border-[#FFC994] bg-[#FFF0DF] p-4 dark:border-orange/40 dark:bg-peach">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#9A4E08] dark:text-[#FFBE7B]">
                        Answer
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                        {activeCard.answer}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                      disabled={currentIndex === 0}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    <Button
                      variant={revealed ? "outline" : "primary"}
                      onClick={() => setRevealed((prev) => !prev)}
                    >
                      {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      {revealed ? "Hide Answer" : "Reveal Answer"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        setCurrentIndex((i) => Math.min(filteredCards.length - 1, i + 1))
                      }
                      disabled={currentIndex >= filteredCards.length - 1}
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleMark("needs_review")}
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-warning" />
                      Need Revision
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleMark("known")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      Known
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowList((prev) => !prev)}
            >
              {showList ? "Hide all cards" : `View all ${filteredCards.length} flashcards`}
            </Button>
          </div>

          {showList && (
            <Card>
              <CardContent className="pt-3">
                <ul className="divide-y divide-border">
                  {filteredCards.map((card, idx) => (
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
