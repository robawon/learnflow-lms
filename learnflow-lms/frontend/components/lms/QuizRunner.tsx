"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import GlowButton from "@/components/ui/GlowButton";
import StatusBadge from "@/components/ui/StatusBadge";
import { apiFetch } from "@/lib/api/client";
import type {
  QuizAttempt,
  QuizDetail,
  QuizQuestion,
  StudentAttemptPayload,
} from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

interface LocalAnswer {
  option_id: string | null;
  response_json: Record<string, unknown>;
}

function formatRemaining(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function isAnswered(ans: LocalAnswer | undefined, q: QuizQuestion): boolean {
  if (!ans) return false;
  const type = q.question_type ?? "single_choice";
  if (type === "single_choice" || type === "true_false") {
    return Boolean(ans.option_id);
  }
  if (type === "multi_select") {
    const ids = ans.response_json.option_ids;
    return Array.isArray(ids) && ids.length > 0;
  }
  if (type === "short_answer" || type === "essay") {
    return typeof ans.response_json.text === "string" && ans.response_json.text.trim().length > 0;
  }
  if (type === "numeric") {
    return ans.response_json.value !== undefined && String(ans.response_json.value).trim() !== "";
  }
  if (type === "matching") {
    const matches = ans.response_json.matches as Record<string, string> | undefined;
    const needed = q.matching_left?.length ?? 0;
    if (!matches || needed === 0) return false;
    return q.matching_left!.every((l) => Boolean(matches[l]));
  }
  return false;
}

function questionTypeLabel(type?: string): string {
  switch (type) {
    case "multi_select":
      return "Multiple Select";
    case "true_false":
      return "True / False";
    case "short_answer":
      return "Short Answer";
    case "numeric":
      return "Numeric";
    case "essay":
      return "Essay";
    case "matching":
      return "Matching";
    default:
      return "Single Choice";
  }
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

// Interactive Student Quiz & Exam Runner:
// - Questions are fetched strictly AFTER starting via safe server RPC (no answer keys leaked).
// - Countdown syncs to server_now & attempt.expires_at (survives page reloads).
// - Debounced autosave persists every change.
// - Supports all 7 question types + optional integrity monitoring.
export default function QuizRunner({ quiz }: { quiz: QuizDetail }) {
  const router = useRouter();
  const inProgressMeta = quiz.my_attempts.find((a) => a.finished_at === null) ?? null;
  const finishedAttempts = quiz.my_attempts.filter((a) => a.finished_at !== null);

  const [payload, setPayload] = useState<StudentAttemptPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, LocalAnswer>>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [busy, setBusy] = useState(false);
  const [loadingResume, setLoadingResume] = useState(Boolean(inProgressMeta));
  const [error, setError] = useState<string | null>(null);
  const [integrityWarning, setIntegrityWarning] = useState<string | null>(null);
  const [integrityCount, setIntegrityCount] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [reviewPayload, setReviewPayload] = useState<StudentAttemptPayload | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const autoSubmittedRef = useRef(false);
  const saveTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const answersRef = useRef(answers);
  answersRef.current = answers;

  const hydrateFromPayload = useCallback((next: StudentAttemptPayload) => {
    setPayload(next);
    setIntegrityCount(next.attempt.integrity_count ?? 0);
    if (next.server_now) {
      setClockOffsetMs(new Date(next.server_now).getTime() - Date.now());
    }
    const map: Record<string, LocalAnswer> = {};
    for (const a of next.saved_answers ?? []) {
      map[a.question_id] = {
        option_id: a.option_id ?? null,
        response_json: a.response_json ?? {},
      };
    }
    setAnswers(map);
  }, []);

  // Automatically resume an existing in-progress attempt on load.
  useEffect(() => {
    if (!inProgressMeta) return;
    let cancelled = false;
    setLoadingResume(true);
    apiFetch<StudentAttemptPayload>(`/quiz-attempts/${inProgressMeta.id}`)
      .then((res) => {
        if (!cancelled) {
          if (res.attempt.finished_at) {
            setReviewPayload(res);
          } else {
            hydrateFromPayload(res);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not resume your attempt.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingResume(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inProgressMeta?.id, hydrateFromPayload]);

  // Persists a single answer to POST /quiz-attempts/:id/save.
  const persistAnswer = useCallback(
    async (attemptId: string, questionId: string, ans: LocalAnswer) => {
      setSaveState("saving");
      try {
        await apiFetch(`/quiz-attempts/${attemptId}/save`, {
          method: "POST",
          body: JSON.stringify({
            question_id: questionId,
            option_id: ans.option_id,
            response_json: ans.response_json,
          }),
        });
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    },
    []
  );

  // Updates local answer state and schedules immediate or debounced autosave.
  const updateAnswer = useCallback(
    (questionId: string, next: LocalAnswer, debounceMs = 0) => {
      setAnswers((prev) => ({ ...prev, [questionId]: next }));
      if (!payload || payload.attempt.finished_at) return;

      const attemptId = payload.attempt.id;
      const existingTimer = saveTimersRef.current[questionId];
      if (existingTimer) clearTimeout(existingTimer);

      if (debounceMs <= 0) {
        void persistAnswer(attemptId, questionId, next);
      } else {
        setSaveState("saving");
        saveTimersRef.current[questionId] = setTimeout(() => {
          void persistAnswer(attemptId, questionId, next);
        }, debounceMs);
      }
    },
    [payload, persistAnswer]
  );

  // Clean up debounce timers on unmount.
  useEffect(() => {
    const timers = saveTimersRef.current;
    return () => {
      for (const k of Object.keys(timers)) {
        clearTimeout(timers[k]);
      }
    };
  }, []);

  // Submits all answers for server-authoritative grading.
  const handleSubmit = useCallback(async () => {
    if (!payload || busy) return;
    setBusy(true);
    setError(null);
    for (const k of Object.keys(saveTimersRef.current)) {
      clearTimeout(saveTimersRef.current[k]);
    }
    try {
      const current = answersRef.current;
      const list = payload.questions.map((q) => ({
        question_id: q.id,
        option_id: current[q.id]?.option_id ?? null,
        response_json: current[q.id]?.response_json ?? {},
      }));
      const result = await apiFetch<StudentAttemptPayload>(
        `/quiz-attempts/${payload.attempt.id}/submit`,
        {
          method: "POST",
          body: JSON.stringify({ answers: list }),
        }
      );
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      setPayload(null);
      setReviewPayload(result);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit quiz");
    } finally {
      setBusy(false);
    }
  }, [payload, busy, router]);

  // Server-authoritative countdown timer synced to attempt.expires_at.
  useEffect(() => {
    if (!payload || payload.attempt.finished_at || !payload.attempt.expires_at) {
      setSecondsLeft(null);
      return;
    }
    autoSubmittedRef.current = false;
    const deadlineMs = new Date(payload.attempt.expires_at).getTime();

    const tick = () => {
      const nowServerMs = Date.now() + clockOffsetMs;
      const left = Math.max(0, Math.floor((deadlineMs - nowServerMs) / 1000));
      setSecondsLeft(left);
      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleSubmit();
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [payload, clockOffsetMs, handleSubmit]);

  // Integrity monitoring when quiz.track_integrity is enabled.
  useEffect(() => {
    if (!payload || payload.attempt.finished_at || !quiz.track_integrity) return;
    const attemptId = payload.attempt.id;

    const report = (
      eventType: "tab_hidden" | "window_blur" | "copy" | "paste" | "fullscreen_exit",
      label: string
    ) => {
      setIntegrityWarning(`Notice logged: ${label}. Please stay on the exam window.`);
      apiFetch<{ logged: boolean; integrity_count: number }>(`/quiz-attempts/${attemptId}/events`, {
        method: "POST",
        body: JSON.stringify({ event_type: eventType }),
      })
        .then((res) => {
          if (typeof res.integrity_count === "number") setIntegrityCount(res.integrity_count);
        })
        .catch(() => {});
    };

    const onVisibility = () => {
      if (document.hidden) report("tab_hidden", "Tab switched or hidden");
    };
    const onBlur = () => report("window_blur", "Window lost focus");
    const onCopy = () => report("copy", "Copy detected");
    const onPaste = () => report("paste", "Paste detected");
    const onFullscreen = () => {
      if (!document.fullscreenElement && quiz.require_fullscreen) {
        report("fullscreen_exit", "Exited fullscreen");
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPaste);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [payload, quiz.track_integrity, quiz.require_fullscreen]);

  // Starts or resumes a quiz attempt via POST /quizzes/:id/attempts.
  async function handleStart() {
    setBusy(true);
    setError(null);
    setReviewPayload(null);
    setIntegrityWarning(null);
    try {
      if (quiz.require_fullscreen && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
      const next = await apiFetch<StudentAttemptPayload>(`/quizzes/${quiz.id}/attempts`, {
        method: "POST",
      });
      hydrateFromPayload(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start quiz");
    } finally {
      setBusy(false);
    }
  }

  // Opens review for a finished attempt.
  async function handleReviewAttempt(attemptId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<StudentAttemptPayload>(`/quiz-attempts/${attemptId}`);
      setReviewPayload(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load attempt review");
    } finally {
      setBusy(false);
    }
  }

  const questionCount = quiz.question_count ?? quiz.questions.length;
  const maxAttempts = quiz.max_attempts ?? 1;
  const attemptsLeft = Math.max(0, maxAttempts - quiz.my_attempts.length);
  const canStart = !payload && attemptsLeft > 0 && questionCount > 0;

  const answeredCount = useMemo(() => {
    if (!payload) return 0;
    return payload.questions.filter((q) => isAnswered(answers[q.id], q)).length;
  }, [payload, answers]);

  if (loadingResume) {
    return (
      <div className="card py-10 text-center text-sm text-muted">
        Loading your in-progress attempt...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {integrityWarning && payload && (
        <div className="rounded-xl border border-warning/40 bg-warning-subtle/40 px-4 py-3 text-sm text-warning flex items-center justify-between gap-3">
          <span>{integrityWarning}</span>
          <button
            type="button"
            onClick={() => setIntegrityWarning(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active quiz attempt */}
      {payload && !payload.attempt.finished_at ? (
        <div className="space-y-5">
          <div className="card sticky top-3 z-20 flex flex-wrap items-center justify-between gap-3 border-primary/30 bg-surface/95 backdrop-blur">
            <div className="space-y-0.5">
              <p className="text-xs font-bold uppercase tracking-wider text-primary">
                Attempt in progress
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                <span>
                  Answered {answeredCount} of {payload.questions.length}
                </span>
                <span>&middot;</span>
                <span>
                  {saveState === "saving"
                    ? "Saving..."
                    : saveState === "saved"
                      ? "All changes saved"
                      : saveState === "error"
                        ? "Save issue — will retry on submit"
                        : "Autosave active"}
                </span>
                {quiz.track_integrity && integrityCount > 0 && (
                  <span className="font-semibold text-warning">
                    &middot; {integrityCount} focus notice(s)
                  </span>
                )}
              </div>
            </div>

            {secondsLeft !== null && (
              <div
                className={`rounded-xl border px-4 py-2 font-mono text-lg font-bold ${
                  secondsLeft <= 60
                    ? "border-danger/40 bg-danger-subtle text-danger"
                    : "border-border bg-surface-2 text-main"
                }`}
              >
                {formatRemaining(secondsLeft)}
              </div>
            )}
          </div>

          <div className="space-y-4">
            {payload.questions.map((q, idx) => {
              const type = q.question_type ?? "single_choice";
              const ans = answers[q.id] ?? { option_id: null, response_json: {} };

              return (
                <div key={q.id} className="card space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="font-medium text-main">
                      {idx + 1}. {q.prompt}
                    </h2>
                    <span className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                      {questionTypeLabel(type)} &middot; {q.points ?? 1} pt
                    </span>
                  </div>

                  {/* Single choice & True/False */}
                  {(type === "single_choice" || type === "true_false") && (
                    <div className="space-y-2">
                      {q.options.map((opt) => {
                        const checked = ans.option_id === opt.id;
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
                                updateAnswer(q.id, {
                                  option_id: opt.id,
                                  response_json: { option_id: opt.id },
                                })
                              }
                            />
                            <span>{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {/* Multi select */}
                  {type === "multi_select" && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted">Select all answers that apply.</p>
                      {q.options.map((opt) => {
                        const selected = Array.isArray(ans.response_json.option_ids)
                          ? (ans.response_json.option_ids as string[])
                          : [];
                        const checked = selected.includes(opt.id);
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
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const nextIds = e.target.checked
                                  ? [...selected, opt.id]
                                  : selected.filter((id) => id !== opt.id);
                                updateAnswer(q.id, {
                                  option_id: null,
                                  response_json: { option_ids: nextIds },
                                });
                              }}
                            />
                            <span>{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {/* Short answer */}
                  {type === "short_answer" && (
                    <input
                      type="text"
                      value={typeof ans.response_json.text === "string" ? ans.response_json.text : ""}
                      onChange={(e) =>
                        updateAnswer(
                          q.id,
                          { option_id: null, response_json: { text: e.target.value } },
                          400
                        )
                      }
                      placeholder="Type your answer..."
                      className="input"
                    />
                  )}

                  {/* Numeric */}
                  {type === "numeric" && (
                    <div className="flex items-center gap-2 max-w-xs">
                      <input
                        type="number"
                        step="any"
                        value={
                          ans.response_json.value !== undefined && ans.response_json.value !== null
                            ? String(ans.response_json.value)
                            : ""
                        }
                        onChange={(e) =>
                          updateAnswer(
                            q.id,
                            {
                              option_id: null,
                              response_json: {
                                value: e.target.value === "" ? "" : Number(e.target.value),
                              },
                            },
                            400
                          )
                        }
                        placeholder="Enter number"
                        className="input"
                      />
                      {q.unit && <span className="text-sm font-medium text-muted">{q.unit}</span>}
                    </div>
                  )}

                  {/* Essay */}
                  {type === "essay" && (
                    <div className="space-y-1.5">
                      <textarea
                        rows={5}
                        value={typeof ans.response_json.text === "string" ? ans.response_json.text : ""}
                        onChange={(e) =>
                          updateAnswer(
                            q.id,
                            { option_id: null, response_json: { text: e.target.value } },
                            500
                          )
                        }
                        placeholder="Write your response..."
                        className="input"
                      />
                      <p className="text-xs text-muted">
                        Words: {countWords(typeof ans.response_json.text === "string" ? ans.response_json.text : "")}
                        {q.max_words ? ` / ${q.max_words} max` : ""}
                      </p>
                    </div>
                  )}

                  {/* Matching */}
                  {type === "matching" && (
                    <div className="space-y-2">
                      {(q.matching_left ?? []).map((leftItem) => {
                        const matches =
                          (ans.response_json.matches as Record<string, string> | undefined) ?? {};
                        return (
                          <div
                            key={leftItem}
                            className="grid gap-2 sm:grid-cols-2 items-center rounded-xl border border-border bg-surface-2/40 p-3"
                          >
                            <span className="text-sm font-medium text-main">{leftItem}</span>
                            <select
                              className="input"
                              value={matches[leftItem] ?? ""}
                              onChange={(e) => {
                                const nextMatches = {
                                  ...matches,
                                  [leftItem]: e.target.value,
                                };
                                updateAnswer(q.id, {
                                  option_id: null,
                                  response_json: { matches: nextMatches },
                                });
                              }}
                            >
                              <option value="">Select match...</option>
                              {(q.matching_right ?? []).map((rightItem) => (
                                <option key={rightItem} value={rightItem}>
                                  {rightItem}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-3">
            <GlowButton variant="traffic" onClick={handleSubmit} disabled={busy}>
              {busy ? "Submitting..." : "Submit Quiz"}
            </GlowButton>
          </div>
        </div>
      ) : (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-semibold text-main">
                {questionCount} question(s) &middot; Pass {quiz.pass_score ?? 50}%
                {quiz.pool_size ? ` · Drawn from question bank` : ""}
              </p>
              <p className="text-xs text-muted">
                Attempts remaining: {attemptsLeft} of {maxAttempts}
                {quiz.duration_min ? ` · Time limit: ${quiz.duration_min} minutes` : ""}
              </p>
              {quiz.accommodation && (
                <p className="text-xs font-medium text-primary">
                  Accommodation active:
                  {quiz.accommodation.extra_minutes > 0
                    ? ` +${quiz.accommodation.extra_minutes} min`
                    : ""}
                  {quiz.accommodation.extra_attempts > 0
                    ? ` +${quiz.accommodation.extra_attempts} attempt(s)`
                    : ""}
                  {quiz.accommodation.extended_due_at
                    ? ` · Extended due ${formatDateTime(quiz.accommodation.extended_due_at)}`
                    : ""}
                </p>
              )}
            </div>
            {canStart ? (
              <GlowButton variant="primary" onClick={handleStart} disabled={busy}>
                {busy ? "Starting..." : finishedAttempts.length > 0 ? "Retake Quiz" : "Start Quiz"}
              </GlowButton>
            ) : (
              <span className="text-xs font-medium text-muted">
                {questionCount === 0
                  ? "Instructor has not published questions yet."
                  : "No attempts remaining."}
              </span>
            )}
          </div>

          {(quiz.track_integrity || quiz.require_fullscreen) && (
            <div className="rounded-xl border border-warning/30 bg-warning-subtle/30 px-4 py-2.5 text-xs text-warning">
              Exam monitoring is enabled for this assessment: tab switches, window focus loss,
              copy/paste events{quiz.require_fullscreen ? ", and exiting fullscreen" : ""} are
              logged for instructor review.
            </div>
          )}
        </div>
      )}

      {/* Submission Result & Optional Review */}
      {reviewPayload && reviewPayload.attempt.finished_at && (
        <div className="card space-y-4 border-2 border-primary/30">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted">Attempt Result</p>
              {reviewPayload.attempt.grading_status === "needs_grading" ? (
                <p className="font-serif text-2xl font-bold text-warning mt-1">
                  Submitted &mdash; Pending manual review
                </p>
              ) : quiz.show_results_mode === "manual" && !reviewPayload.reveal_key ? (
                <p className="font-serif text-2xl font-bold text-main mt-1">
                  Submitted &mdash; Results awaiting release
                </p>
              ) : (
                <p className="font-serif text-3xl font-extrabold text-main mt-1">
                  {reviewPayload.attempt.score ?? 0}% &middot;{" "}
                  <span className={reviewPayload.attempt.passed ? "text-success" : "text-warning"}>
                    {reviewPayload.attempt.passed ? "Passed" : "Did not pass"}
                  </span>
                </p>
              )}
              {reviewPayload.attempt.total_points !== null &&
                reviewPayload.attempt.earned_points !== null &&
                reviewPayload.attempt.earned_points !== undefined && (
                  <p className="text-xs text-muted mt-1">
                    Points: {reviewPayload.attempt.earned_points} /{" "}
                    {reviewPayload.attempt.total_points} &middot; Passing threshold:{" "}
                    {quiz.pass_score ?? 50}%
                  </p>
                )}
            </div>
            <button
              type="button"
              onClick={() => setReviewPayload(null)}
              className="btn-ghost text-xs"
            >
              Close
            </button>
          </div>

          {reviewPayload.reveal_key && reviewPayload.questions.length > 0 && (
            <div className="space-y-3 border-t border-border/60 pt-4">
              {reviewPayload.questions.map((q, idx) => {
                const ar = q.answer_result;
                return (
                  <div
                    key={q.id}
                    className={`rounded-xl border p-3 text-sm space-y-1.5 ${
                      ar?.needs_manual_grade
                        ? "border-warning/40 bg-warning-subtle/20"
                        : ar?.is_correct
                          ? "border-success/40 bg-success-subtle/20"
                          : "border-danger/30 bg-danger-subtle/20"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-main">
                        {idx + 1}. {q.prompt}
                      </p>
                      <span className="text-xs font-semibold text-muted shrink-0">
                        {ar?.needs_manual_grade
                          ? "Pending"
                          : `${ar?.earned_points ?? 0} / ${q.points ?? 1} pt`}
                      </span>
                    </div>
                    {ar?.feedback && (
                      <p className="text-xs text-main">
                        <span className="font-semibold">Instructor feedback:</span> {ar.feedback}
                      </p>
                    )}
                    {q.explanation && (
                      <p className="text-xs text-muted">
                        <span className="font-semibold">Explanation:</span> {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Attempt history */}
      {finishedAttempts.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-serif text-lg font-bold text-main">Your Attempts</h2>
          <div className="space-y-2">
            {finishedAttempts.map((a: QuizAttempt, idx: number) => (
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
                  {a.grading_status === "needs_grading" ? (
                    <StatusBadge status="needs_grading" size="sm" />
                  ) : quiz.show_results_mode === "manual" && !quiz.results_released_at ? (
                    <StatusBadge status="submitted" size="sm" />
                  ) : (
                    <>
                      <span className="font-serif text-lg font-bold text-main">
                        {a.score ?? 0}%
                      </span>
                      <StatusBadge status={a.passed ? "graded" : "failed"} size="sm" />
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleReviewAttempt(a.id)}
                    className="btn-ghost text-xs"
                  >
                    View
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
