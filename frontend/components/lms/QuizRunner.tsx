"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch } from "@/lib/api/client";
import type { QuizAttempt, QuizDetail, QuizQuestion } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Deterministic shuffle helper when quiz.shuffle is enabled.
function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Formats remaining seconds into mm:ss countdown string.
function formatRemaining(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

// Interactive Student Quiz Runner: handles starting/resuming attempts, countdown timer, option selection, and server-side grading.
export default function QuizRunner({ quiz }: { quiz: QuizDetail }) {
  const router = useRouter();
  const inProgress = quiz.my_attempts.find((a) => a.finished_at === null) ?? null;
  const finishedAttempts = quiz.my_attempts.filter((a) => a.finished_at !== null);

  const [activeAttempt, setActiveAttempt] = useState<QuizAttempt | null>(inProgress);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const a of inProgress?.quiz_answers ?? []) {
      if (a.option_id) initial[a.question_id] = a.option_id;
    }
    return initial;
  });
  const [latestResult, setLatestResult] = useState<QuizAttempt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const autoSubmittedRef = useRef(false);

  const orderedQuestions: QuizQuestion[] = useMemo(() => {
    if (!activeAttempt) return quiz.questions;
    return quiz.shuffle ? shuffleArray(quiz.questions) : quiz.questions;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAttempt?.id]);

  // Submits selected answers to Express POST /quiz-attempts/:id/submit for RPC grading.
  const handleSubmit = useCallback(async () => {
    if (!activeAttempt || busy) return;
    setBusy(true);
    setError(null);
    try {
      const payload = quiz.questions.map((q) => ({
        question_id: q.id,
        option_id: answers[q.id] ?? null,
      }));
      const graded = await apiFetch<QuizAttempt>(`/quiz-attempts/${activeAttempt.id}/submit`, {
        method: "POST",
        body: JSON.stringify({ answers: payload }),
      });
      setActiveAttempt(null);
      setLatestResult(graded);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit quiz");
    } finally {
      setBusy(false);
    }
  }, [activeAttempt, answers, busy, quiz.questions, router]);

  // Countdown timer when quiz.duration_min is configured.
  useEffect(() => {
    if (!activeAttempt || !quiz.duration_min) {
      setSecondsLeft(null);
      return;
    }
    autoSubmittedRef.current = false;
    const deadlineMs = new Date(activeAttempt.started_at).getTime() + quiz.duration_min * 60000;

    const tick = () => {
      const left = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleSubmit();
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeAttempt, quiz.duration_min, handleSubmit]);

  // Starts or resumes a quiz attempt via Express POST /quizzes/:id/attempts.
  async function handleStart() {
    setBusy(true);
    setError(null);
    setLatestResult(null);
    try {
      const attempt = await apiFetch<QuizAttempt>(`/quizzes/${quiz.id}/attempts`, {
        method: "POST",
      });
      setActiveAttempt(attempt);
      setAnswers({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start quiz");
    } finally {
      setBusy(false);
    }
  }

  const maxAttempts = quiz.max_attempts ?? 1;
  const attemptsLeft = Math.max(0, maxAttempts - quiz.my_attempts.length);
  const canStart = !activeAttempt && attemptsLeft > 0 && quiz.questions.length > 0;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {latestResult && (
        <div
          className={`card space-y-2 border-2 ${
            latestResult.passed
              ? "border-success/40 bg-success-subtle/30"
              : "border-warning/40 bg-warning-subtle/30"
          }`}
        >
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Quiz Result</p>
          <p className="font-serif text-3xl font-extrabold text-main">
            {latestResult.score ?? 0}% &middot;{" "}
            <span className={latestResult.passed ? "text-success" : "text-warning"}>
              {latestResult.passed ? "Passed" : "Did not pass"}
            </span>
          </p>
          <p className="text-xs text-muted">
            Passing threshold: {quiz.pass_score ?? 50}%.
          </p>
        </div>
      )}

      {/* Active quiz attempt */}
      {activeAttempt ? (
        <div className="space-y-5">
          <div className="card flex flex-wrap items-center justify-between gap-3 border-primary/30 bg-primary-subtle/20">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary">
                Attempt in progress
              </p>
              <p className="text-sm text-muted">
                Answered {Object.keys(answers).length} of {orderedQuestions.length} question(s)
              </p>
            </div>
            {secondsLeft !== null && (
              <div
                className={`rounded-xl px-4 py-2 font-mono text-lg font-bold border ${
                  secondsLeft <= 60
                    ? "border-danger/40 bg-danger-subtle text-danger"
                    : "border-border bg-surface text-main"
                }`}
              >
                ⏱ {formatRemaining(secondsLeft)}
              </div>
            )}
          </div>

          <div className="space-y-4">
            {orderedQuestions.map((q, idx) => (
              <div key={q.id} className="card space-y-3">
                <h2 className="font-medium text-main">
                  {idx + 1}. {q.prompt}
                </h2>
                <div className="space-y-2">
                  {q.options.map((opt) => {
                    const checked = answers[q.id] === opt.id;
                    return (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition ${
                          checked
                            ? "border-primary bg-primary-subtle/40 font-medium text-main"
                            : "border-border bg-surface-2/40 text-muted hover:border-primary/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q_${q.id}`}
                          value={opt.id}
                          checked={checked}
                          onChange={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: opt.id,
                            }))
                          }
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-3">
            <GlowButton variant="traffic" onClick={handleSubmit} disabled={busy}>
              {busy ? "Grading..." : "Submit Quiz"}
            </GlowButton>
          </div>
        </div>
      ) : (
        <div className="card flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-semibold text-main">
              {quiz.questions.length} question(s) &middot; Pass {quiz.pass_score ?? 50}%
            </p>
            <p className="text-xs text-muted">
              Attempts remaining: {attemptsLeft} of {maxAttempts}
              {quiz.duration_min ? ` · Time limit: ${quiz.duration_min} minutes` : ""}
            </p>
          </div>
          {canStart ? (
            <GlowButton variant="primary" onClick={handleStart} disabled={busy}>
              {busy ? "Starting..." : finishedAttempts.length > 0 ? "Retake Quiz" : "Start Quiz"}
            </GlowButton>
          ) : (
            <span className="text-xs font-medium text-muted">
              {quiz.questions.length === 0
                ? "Instructor has not published questions yet."
                : "No attempts remaining."}
            </span>
          )}
        </div>
      )}

      {/* Attempt history */}
      {finishedAttempts.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-serif text-lg font-bold text-main">Your Attempts</h2>
          <div className="space-y-2">
            {finishedAttempts.map((a, idx) => (
              <div key={a.id} className="card flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-semibold text-main">
                    Attempt #{finishedAttempts.length - idx}
                  </p>
                  <p className="text-xs text-muted">
                    Finished {a.finished_at ? formatDateTime(a.finished_at) : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-serif text-lg font-bold text-main">{a.score ?? 0}%</span>
                  <StatusBadge status={a.passed ? "graded" : "pending"} size="sm" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
