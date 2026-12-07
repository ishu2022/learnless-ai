"use client";

import { CheckCircle2, HelpCircle, RotateCcw, XCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  useGenerateQuiz,
  useQuizzesOverview,
  useSubmitQuizAttempt,
} from "@/hooks/use-course-learning";
import type { CourseDetail, Quiz, QuizAttempt } from "@/types/course";

const OPTION_LABELS = ["A", "B", "C", "D"];

export function QuizzesTab({
  course,
  defaultVideoId,
  onGoToTranscripts,
}: {
  course: CourseDetail;
  defaultVideoId?: string;
  onGoToTranscripts: () => void;
}) {
  const { showToast } = useToast();
  const { data: overview, isLoading, error, refetch } = useQuizzesOverview(course.id);
  const generateMutation = useGenerateQuiz(course.id);
  const submitMutation = useSubmitQuizAttempt(course.id);

  const [numQuestions, setNumQuestions] = useState(5);
  const [selectedVideoId, setSelectedVideoId] = useState(defaultVideoId ?? "all");
  const [customTitle, setCustomTitle] = useState("");
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [viewedAttempt, setViewedAttempt] = useState<QuizAttempt | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const readyVideos = [...course.videos]
    .filter((v) => v.has_transcript || v.status === "ready")
    .sort((a, b) => a.position - b.position);

  const quizzes = overview?.quizzes ?? [];
  const attempts = overview?.attempts ?? [];

  useEffect(() => {
    if (quizzes.length > 0 && (!activeQuizId || !quizzes.some((q) => q.id === activeQuizId))) {
      setActiveQuizId(quizzes[0].id);
    }
  }, [quizzes, activeQuizId]);

  const activeQuiz: Quiz | null = quizzes.find((q) => q.id === activeQuizId) ?? quizzes[0] ?? null;

  async function handleGenerate() {
    setActionError(null);
    setViewedAttempt(null);
    try {
      const created = await generateMutation.mutateAsync({
        num_questions: numQuestions,
        video_id: selectedVideoId === "all" ? null : selectedVideoId,
        title: customTitle.trim() || null,
      });
      setActiveQuizId(created.id);
      setAnswers({});
      setCustomTitle("");
      showToast("Quiz generated from course content.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not generate quiz.");
    }
  }

  async function handleSubmit() {
    if (!activeQuiz) return;
    setActionError(null);
    const payload = activeQuiz.questions.map((q) => ({
      question_id: q.id,
      selected_index: answers[q.id],
    }));

    try {
      const result = await submitMutation.mutateAsync({
        quizId: activeQuiz.id,
        answers: payload,
      });
      setViewedAttempt(result);
      showToast(`Quiz graded: ${result.score}/${result.total_questions} (${result.percentage}%).`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not submit quiz.");
    }
  }

  const allAnswered =
    activeQuiz !== null &&
    activeQuiz.questions.length > 0 &&
    activeQuiz.questions.every((q) => answers[q.id] !== undefined);

  const answeredProgress =
    activeQuiz && activeQuiz.questions.length > 0
      ? (Object.keys(answers).length / activeQuiz.questions.length) * 100
      : 0;

  return (
    <section className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-primary" />
            Multiple-Choice Quizzes
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Test your understanding with 4-option quizzes generated strictly from course content.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Number of questions"
              value={numQuestions}
              onChange={(e) => setNumQuestions(Number(e.target.value))}
              disabled={generateMutation.isPending}
              className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
            >
              <option value={3}>3 questions</option>
              <option value={5}>5 questions</option>
              <option value={10}>10 questions</option>
            </select>

            {!defaultVideoId && (
              <select
                aria-label="Quiz video source"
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

            <Input
              type="text"
              placeholder="Optional quiz title…"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              maxLength={255}
              disabled={generateMutation.isPending}
              className="max-w-xs"
            />

            <Button
              onClick={handleGenerate}
              disabled={generateMutation.isPending || readyVideos.length === 0}
            >
              {generateMutation.isPending ? "Generating Quiz…" : "Generate Quiz"}
            </Button>
          </div>

          {actionError && (
            <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {actionError}
            </p>
          )}
        </CardContent>
      </Card>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : error ? (
        <div role="alert" className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
          <p>{error instanceof Error ? error.message : "Could not load quizzes."}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : readyVideos.length === 0 ? (
        <EmptyState
          icon={HelpCircle}
          title="No transcripts ready yet"
          description="Extract at least one usable video transcript before generating a quiz."
          action={
            <Button variant="outline" onClick={onGoToTranscripts}>
              Go to Transcript
            </Button>
          }
        />
      ) : quizzes.length === 0 ? (
        <EmptyState
          icon={HelpCircle}
          title="No quizzes yet"
          description="Click Generate Quiz above to create a 4-option MCQ quiz from your course."
        />
      ) : (
        <>
          {quizzes.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {quizzes.map((q) => (
                <Button
                  key={q.id}
                  size="sm"
                  variant={q.id === activeQuiz?.id ? "blue" : "outline"}
                  onClick={() => {
                    setActiveQuizId(q.id);
                    setAnswers({});
                    setViewedAttempt(null);
                  }}
                >
                  {q.title} ({q.question_count} Qs)
                </Button>
              ))}
            </div>
          )}

          {viewedAttempt ? (
            <Card>
              <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>{viewedAttempt.quiz_title} — Results</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Final Score:{" "}
                    <strong className="text-foreground">
                      {viewedAttempt.score} / {viewedAttempt.total_questions}
                    </strong>{" "}
                    ({viewedAttempt.percentage}%)
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setViewedAttempt(null);
                    setAnswers({});
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                  Retry Quiz
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {viewedAttempt.feedback.map((item, idx) => (
                  <div
                    key={item.question_id}
                    className="rounded-xl border border-border bg-white p-4 shadow-sm dark:bg-card"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-brand-deep">
                        {idx + 1}. {item.question}
                      </p>
                      {item.is_correct ? (
                        <Badge variant="success" className="shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Correct
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="shrink-0">
                          <XCircle className="h-3.5 w-3.5" />
                          Incorrect
                        </Badge>
                      )}
                    </div>

                    <ul className="mt-3 flex flex-col gap-2">
                      {item.options.map((opt, optIdx) => {
                        const isCorrectOpt = optIdx === item.correct_option_index;
                        const isSelected = optIdx === item.selected_index;
                        let style = "border-border bg-[#F3F8FF]/50 dark:bg-surface-blue/40";
                        if (isCorrectOpt) {
                          style =
                            "border-[#2B9A6E] bg-[#DDF4EC] text-[#145C40] font-semibold dark:bg-mint dark:text-[#84E7C1]";
                        } else if (isSelected && !isCorrectOpt) {
                          style = "border-destructive bg-destructive/10 text-destructive";
                        }
                        return (
                          <li
                            key={optIdx}
                            className={`rounded-md border px-3 py-2 text-sm ${style}`}
                          >
                            <span className="mr-2 font-semibold">{OPTION_LABELS[optIdx]}.</span>
                            {opt}
                          </li>
                        );
                      })}
                    </ul>

                    <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                      <strong>Explanation:</strong> {item.explanation}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : (
            activeQuiz && (
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{activeQuiz.title}</CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {Object.keys(answers).length} of {activeQuiz.questions.length} answered
                    </p>
                  </div>
                  <Badge variant={activeQuiz.generation_mode === "demo" ? "warning" : "success"}>
                    {activeQuiz.generation_mode === "demo" ? "Demo Mode" : "AI Generated"}
                  </Badge>
                </CardHeader>
                <CardContent className="flex flex-col gap-5">
                  <ProgressBar value={answeredProgress} />

                  {activeQuiz.questions.map((q, qIdx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-border bg-white p-4 shadow-sm dark:bg-card"
                    >
                      <p className="font-semibold text-brand-deep">
                        {qIdx + 1}. {q.question}
                      </p>
                      {q.video_title && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Source: {q.video_title}
                        </p>
                      )}
                      <div className="mt-3 flex flex-col gap-2">
                        {q.options.map((opt, optIdx) => {
                          const selected = answers[q.id] === optIdx;
                          return (
                            <label
                              key={optIdx}
                              className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                                selected
                                  ? "border-[#2463A6] bg-[#EAF3FF] font-semibold text-[#174A83] dark:border-primary dark:bg-accent dark:text-accent-foreground"
                                  : "border-border bg-white hover:bg-[#F3F8FF] dark:bg-card dark:hover:bg-muted"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`question-${q.id}`}
                                checked={selected}
                                onChange={() =>
                                  setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                }
                                className="accent-primary"
                              />
                              <span>
                                <strong className="mr-1.5">{OPTION_LABELS[optIdx]}.</strong>
                                {opt}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-muted-foreground">
                      Select an answer for every question to calculate your score.
                    </p>
                    <Button
                      onClick={handleSubmit}
                      disabled={!allAnswered || submitMutation.isPending}
                    >
                      {submitMutation.isPending ? "Grading…" : "Submit Quiz"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          )}

          {attempts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Recent Quiz Attempts</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border">
                  {attempts.map((att) => (
                    <li
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium">{att.quiz_title}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(att.created_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant={att.percentage >= 60 ? "success" : "muted"}>
                          {att.score}/{att.total_questions} ({att.percentage}%)
                        </Badge>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setViewedAttempt(att)}
                        >
                          Review
                        </Button>
                      </div>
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
