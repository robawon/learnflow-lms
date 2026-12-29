"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import StatusBadge from "@/components/ui/StatusBadge";
import QuizCsvImport from "@/components/lms/QuizCsvImport";
import { apiFetch, apiFetchPaginated, getApiBase } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import type {
  QuizAccommodationItem,
  QuizAttempt,
  QuizDetail,
  QuizItemAnalysis,
  QuizMatchingPair,
  QuizMonitorSnapshot,
  QuizQuestion,
  QuizQuestionType,
  QuizShowResultsMode,
} from "@/lib/types";
import { formatDateTime, toLocalInputValue } from "@/lib/utils";

type StudioTab = "questions" | "grading" | "monitor" | "accommodations" | "analysis";

interface EnrolledStudentLite {
  id: string;
  full_name: string;
  email: string | null;
  user_code?: string | null;
}

const QUESTION_TYPE_OPTIONS: Array<{ value: QuizQuestionType; label: string }> = [
  { value: "single_choice", label: "Single choice (MCQ)" },
  { value: "multi_select", label: "Multiple select" },
  { value: "true_false", label: "True / False" },
  { value: "short_answer", label: "Short answer" },
  { value: "numeric", label: "Numeric (± tolerance)" },
  { value: "essay", label: "Essay (manual grade)" },
  { value: "matching", label: "Matching pairs" },
];

function typeBadgeLabel(t?: string): string {
  return QUESTION_TYPE_OPTIONS.find((o) => o.value === t)?.label ?? "Single choice";
}

function formatResponsePreview(q: QuizQuestion, responseJson?: Record<string, unknown>, optionId?: string | null): string {
  const type = q.question_type ?? "single_choice";
  if (type === "single_choice" || type === "true_false") {
    const chosenId = optionId ?? (typeof responseJson?.option_id === "string" ? responseJson.option_id : null);
    if (!chosenId) return "No answer";
    return q.options.find((o) => o.id === chosenId)?.label ?? "Unknown option";
  }
  if (type === "multi_select") {
    const ids = Array.isArray(responseJson?.option_ids) ? (responseJson.option_ids as string[]) : [];
    if (ids.length === 0) return "No selection";
    return ids.map((id) => q.options.find((o) => o.id === id)?.label ?? id).join(", ");
  }
  if (type === "short_answer" || type === "essay") {
    const text = typeof responseJson?.text === "string" ? responseJson.text : "";
    return text.trim() || "No answer";
  }
  if (type === "numeric") {
    const val = responseJson?.value;
    return val !== undefined && val !== null && String(val) !== "" ? String(val) : "No answer";
  }
  if (type === "matching") {
    const matches = (responseJson?.matches as Record<string, string> | undefined) ?? {};
    const entries = Object.entries(matches);
    if (entries.length === 0) return "No matches";
    return entries.map(([l, r]) => `${l} → ${r}`).join(" | ");
  }
  return "—";
}

export default function InstructorQuizStudio({
  initialQuiz,
  initialAttempts,
  readOnly = false,
}: {
  initialQuiz: QuizDetail;
  initialAttempts: QuizAttempt[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<StudioTab>("questions");
  const [quiz, setQuiz] = useState<QuizDetail>(initialQuiz);
  const [questionSearch, setQuestionSearch] = useState("");
  const [questionTypeFilter, setQuestionTypeFilter] = useState<QuizQuestionType | "all">("all");
  const [questionDifficultyFilter, setQuestionDifficultyFilter] = useState<
    "all" | "easy" | "medium" | "hard"
  >("all");
  const [questionTopicFilter, setQuestionTopicFilter] = useState("");
  const [attempts, setAttempts] = useState<QuizAttempt[]>(initialAttempts);
  const [monitor, setMonitor] = useState<QuizMonitorSnapshot | null>(null);
  const [analysis, setAnalysis] = useState<QuizItemAnalysis | null>(null);
  const [accommodations, setAccommodations] = useState<QuizAccommodationItem[]>([]);
  const [roster, setRoster] = useState<EnrolledStudentLite[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Settings state
  const [title, setTitle] = useState(initialQuiz.title);
  const [description, setDescription] = useState(initialQuiz.description ?? "");
  const [instructions, setInstructions] = useState(initialQuiz.instructions ?? "");
  const [passScore, setPassScore] = useState(String(initialQuiz.pass_score ?? 50));
  const [maxAttempts, setMaxAttempts] = useState(String(initialQuiz.max_attempts ?? 1));
  const [durationMin, setDurationMin] = useState(
    initialQuiz.duration_min ? String(initialQuiz.duration_min) : ""
  );
  const [poolSize, setPoolSize] = useState(initialQuiz.pool_size ? String(initialQuiz.pool_size) : "");
  const [opensAt, setOpensAt] = useState(
    initialQuiz.opens_at ? toLocalInputValue(new Date(initialQuiz.opens_at)) : ""
  );
  const [dueAt, setDueAt] = useState(
    initialQuiz.due_at ? toLocalInputValue(new Date(initialQuiz.due_at)) : ""
  );
  const [showResultsMode, setShowResultsMode] = useState<QuizShowResultsMode>(
    initialQuiz.show_results_mode ?? "immediately"
  );
  const [shuffle, setShuffle] = useState(initialQuiz.shuffle !== false);
  const [shuffleOptions, setShuffleOptions] = useState(initialQuiz.shuffle_options !== false);
  const [trackIntegrity, setTrackIntegrity] = useState(Boolean(initialQuiz.track_integrity));
  const [requireFullscreen, setRequireFullscreen] = useState(Boolean(initialQuiz.require_fullscreen));

  // New question builder state
  const [qType, setQType] = useState<QuizQuestionType>("single_choice");
  const [qPrompt, setQPrompt] = useState("");
  const [qPoints, setQPoints] = useState("1");
  const [qTopic, setQTopic] = useState("");
  const [qDifficulty, setQDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [qExplanation, setQExplanation] = useState("");
  const [qOptions, setQOptions] = useState<Array<{ label: string; is_correct: boolean }>>([
    { label: "", is_correct: true },
    { label: "", is_correct: false },
    { label: "", is_correct: false },
    { label: "", is_correct: false },
  ]);
  const [tfCorrect, setTfCorrect] = useState<boolean>(true);
  const [shortAccepted, setShortAccepted] = useState("");
  const [shortCaseSensitive, setShortCaseSensitive] = useState(false);
  const [shortMatchMode, setShortMatchMode] = useState<"exact" | "contains">("exact");
  const [numericValue, setNumericValue] = useState("");
  const [numericTolerance, setNumericTolerance] = useState("0");
  const [numericUnit, setNumericUnit] = useState("");
  const [essayRubric, setEssayRubric] = useState("");
  const [essayMaxWords, setEssayMaxWords] = useState("");
  const [matchingPairs, setMatchingPairs] = useState<QuizMatchingPair[]>([
    { left: "", right: "" },
    { left: "", right: "" },
  ]);

  // Manual grading state: map attemptId -> questionId -> { earned_points, feedback }
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<string, Record<string, { earned_points: string; feedback: string }>>
  >({});
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);

  // Accommodation form state
  const [accStudentId, setAccStudentId] = useState("");
  const [accExtraMin, setAccExtraMin] = useState("15");
  const [accExtraAttempts, setAccExtraAttempts] = useState("0");
  const [accExtendedDue, setAccExtendedDue] = useState("");
  const [accNote, setAccNote] = useState("");

  const questionTopics = useMemo(
    () =>
      Array.from(
        new Set(
          quiz.questions
            .map((question) => question.topic?.trim())
            .filter((topic): topic is string => Boolean(topic))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [quiz.questions]
  );
  const filteredQuestions = useMemo(() => {
    const search = questionSearch.trim().toLocaleLowerCase();
    return quiz.questions
      .map((question, index) => ({ question, index }))
      .filter(({ question }) => {
        const type = question.question_type ?? "single_choice";
        const difficulty = question.difficulty ?? "medium";
        const topic = question.topic?.trim() ?? "";
        return (
          (!search || question.prompt.toLocaleLowerCase().includes(search)) &&
          (questionTypeFilter === "all" || type === questionTypeFilter) &&
          (questionDifficultyFilter === "all" || difficulty === questionDifficultyFilter) &&
          (!questionTopicFilter || topic === questionTopicFilter)
        );
      });
  }, [quiz.questions, questionSearch, questionTypeFilter, questionDifficultyFilter, questionTopicFilter]);

  const flash = (msg: string) => {
    setError(null);
    setNotice(msg);
  };

  const refreshQuiz = useCallback(async () => {
    const next = await apiFetch<QuizDetail>(`/quizzes/${quiz.id}`);
    setQuiz(next);
  }, [quiz.id]);

  const refreshAttempts = useCallback(async () => {
    const res = await apiFetchPaginated<QuizAttempt>(`/quizzes/${quiz.id}/attempts?page=1&pageSize=100`);
    setAttempts(res.data);
  }, [quiz.id]);

  const refreshMonitor = useCallback(async () => {
    const snap = await apiFetch<QuizMonitorSnapshot>(`/quizzes/${quiz.id}/monitor`);
    setMonitor(snap);
  }, [quiz.id]);

  const refreshAnalysis = useCallback(async () => {
    const data = await apiFetch<QuizItemAnalysis>(`/quizzes/${quiz.id}/analysis`);
    setAnalysis(data);
  }, [quiz.id]);

  const refreshAccommodations = useCallback(async () => {
    const data = await apiFetch<{
      accommodations: QuizAccommodationItem[];
      students: EnrolledStudentLite[];
    }>(`/quizzes/${quiz.id}/accommodations`);
    setAccommodations(data.accommodations);
    setRoster(data.students);
  }, [quiz.id]);

  // Lazy-load tab data
  useEffect(() => {
    if (tab === "grading") void refreshAttempts().catch(() => {});
    if (tab === "monitor") void refreshMonitor().catch(() => {});
    if (tab === "analysis") void refreshAnalysis().catch(() => {});
    if (tab === "accommodations") void refreshAccommodations().catch(() => {});
  }, [tab, refreshAttempts, refreshMonitor, refreshAnalysis, refreshAccommodations]);

  // Live exam monitor: Supabase Realtime + 10s polling fallback
  useEffect(() => {
    if (tab !== "monitor") return;
    const interval = setInterval(() => {
      void refreshMonitor().catch(() => {});
    }, 10000);

    const supabase = createClient();
    const channel = supabase
      .channel(`quiz-monitor-${quiz.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "quiz_attempts", filter: `quiz_id=eq.${quiz.id}` },
        () => {
          void refreshMonitor().catch(() => {});
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "quiz_integrity_events" },
        () => {
          void refreshMonitor().catch(() => {});
        }
      )
      .subscribe();

    return () => {
      clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [tab, quiz.id, refreshMonitor]);

  // Save quiz settings
  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<QuizDetail>(`/quizzes/${quiz.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title,
          description: description || null,
          instructions: instructions || null,
          pass_score: Number(passScore || 50),
          max_attempts: Number(maxAttempts || 1),
          duration_min: durationMin ? Number(durationMin) : null,
          pool_size: poolSize ? Number(poolSize) : null,
          opens_at: opensAt || null,
          due_at: dueAt || null,
          show_results_mode: showResultsMode,
          shuffle,
          shuffle_options: shuffleOptions,
          track_integrity: trackIntegrity,
          require_fullscreen: requireFullscreen,
        }),
      });
      setQuiz((prev) => ({ ...prev, ...updated }));
      flash("Quiz settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setBusy(false);
    }
  }

  // Release / hide manual results
  async function handleToggleRelease(release: boolean) {
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<QuizDetail>(`/quizzes/${quiz.id}`, {
        method: "PATCH",
        body: JSON.stringify({ release_results: release }),
      });
      setQuiz((prev) => ({ ...prev, ...updated }));
      flash(release ? "Results released to students." : "Results hidden from students.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update release status");
    } finally {
      setBusy(false);
    }
  }

  // Add new question
  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        prompt: qPrompt,
        question_type: qType,
        points: Number(qPoints || 1),
        topic: qTopic || null,
        difficulty: qDifficulty,
        explanation: qExplanation || null,
        options: [],
        answer_key: {},
      };

      if (qType === "single_choice" || qType === "multi_select") {
        body.options = qOptions.filter((o) => o.label.trim().length > 0);
      } else if (qType === "true_false") {
        body.answer_key = { value: tfCorrect };
      } else if (qType === "short_answer") {
        const accepted = shortAccepted
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        body.answer_key = {
          accepted,
          case_sensitive: shortCaseSensitive,
          match_mode: shortMatchMode,
        };
      } else if (qType === "numeric") {
        body.answer_key = {
          value: Number(numericValue),
          tolerance: Number(numericTolerance || 0),
          unit: numericUnit || null,
        };
      } else if (qType === "essay") {
        body.answer_key = {
          rubric: essayRubric || null,
          max_words: essayMaxWords ? Number(essayMaxWords) : null,
        };
      } else if (qType === "matching") {
        body.answer_key = {
          pairs: matchingPairs.filter((p) => p.left.trim() && p.right.trim()),
        };
      }

      await apiFetch(`/quizzes/${quiz.id}/questions`, {
        method: "POST",
        body: JSON.stringify(body),
      });

      setQPrompt("");
      setQTopic("");
      setQExplanation("");
      setShortAccepted("");
      setNumericValue("");
      setNumericUnit("");
      setEssayRubric("");
      setEssayMaxWords("");
      setQOptions([
        { label: "", is_correct: true },
        { label: "", is_correct: false },
        { label: "", is_correct: false },
        { label: "", is_correct: false },
      ]);
      setMatchingPairs([
        { left: "", right: "" },
        { left: "", right: "" },
      ]);

      await refreshQuiz();
      flash("Question added to quiz bank.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add question");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteQuestion(questionId: string) {
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/quiz-questions/${questionId}`, { method: "DELETE" });
      await refreshQuiz();
      flash("Question removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete question");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteQuiz() {
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/quizzes/${quiz.id}`, { method: "DELETE" });
      router.push(`/instructor/courses/${quiz.course_id}/quizzes`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete quiz");
      setBusy(false);
    }
  }

  // Regrade all attempts
  async function handleRegradeAll() {
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ regraded_attempts: number }>(`/quizzes/${quiz.id}/regrade`, {
        method: "POST",
      });
      await refreshAttempts();
      flash(`Regraded ${res.regraded_attempts} attempt(s) using current answer keys.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not regrade attempts");
    } finally {
      setBusy(false);
    }
  }

  // Formula-safe authenticated CSV export
  async function handleExportCsv() {
    setError(null);
    try {
      const { data: { session } } = await createClient().auth.getSession();
      const token = session?.access_token;
      const res = await fetch(`${getApiBase()}/quizzes/${quiz.id}/export-csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Could not export CSV");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${quiz.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "quiz"}-results.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  }

  // Save manual grades for one attempt
  async function handleSaveAttemptGrades(attempt: QuizAttempt) {
    if (readOnly) return;
    const draft = gradeDrafts[attempt.id] ?? {};
    const grades = quiz.questions
      .filter((q) => draft[q.id] !== undefined)
      .map((q) => ({
        question_id: q.id,
        earned_points: Number(draft[q.id].earned_points || 0),
        feedback: draft[q.id].feedback || null,
      }));
    if (grades.length === 0) return;

    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/quiz-attempts/${attempt.id}/grade`, {
        method: "PATCH",
        body: JSON.stringify({ grades }),
      });
      await refreshAttempts();
      flash("Grades saved and total score recomputed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save grades");
    } finally {
      setBusy(false);
    }
  }

  // Save accommodation
  async function handleSaveAccommodation(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly || !accStudentId) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/quizzes/${quiz.id}/accommodations`, {
        method: "PUT",
        body: JSON.stringify({
          student_id: accStudentId,
          extra_minutes: Number(accExtraMin || 0),
          extra_attempts: Number(accExtraAttempts || 0),
          extended_due_at: accExtendedDue || null,
          note: accNote || null,
        }),
      });
      setAccStudentId("");
      setAccNote("");
      setAccExtendedDue("");
      await refreshAccommodations();
      flash("Student accommodation saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save accommodation");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccommodation(studentId: string) {
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/quizzes/${quiz.id}/accommodations/${studentId}`, { method: "DELETE" });
      await refreshAccommodations();
      flash("Accommodation removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove accommodation");
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ id: StudioTab; label: string }> = [
    { id: "questions", label: `Questions (${quiz.questions.length})` },
    { id: "grading", label: `Attempts & Grading (${attempts.length})` },
    { id: "monitor", label: "Live Monitor" },
    { id: "accommodations", label: "Accommodations" },
    { id: "analysis", label: "Item Analysis" },
  ];

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl border border-success/30 bg-success-subtle/30 px-4 py-3 text-sm text-success flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={
                tab === t.id
                  ? "rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-white"
                  : "rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-muted hover:text-main"
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleExportCsv} className="btn-ghost text-xs">
            Export CSV
          </button>
          {!readOnly && quiz.show_results_mode === "manual" && (
            <button
              type="button"
              onClick={() => handleToggleRelease(!quiz.results_released_at)}
              disabled={busy}
              className="btn-ghost text-xs"
            >
              {quiz.results_released_at ? "Hide Results" : "Release Results"}
            </button>
          )}
          {!readOnly && (
            <button type="button" onClick={handleDeleteQuiz} disabled={busy} className="btn-danger text-xs">
              Delete Quiz
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: Questions & Settings */}
      {tab === "questions" && (
        <div className="space-y-6">
          <details className="card space-y-3">
            <summary className="cursor-pointer text-sm font-semibold text-primary">
              Quiz &amp; Exam Settings
            </summary>
            <form onSubmit={handleSaveSettings} className="mt-3 space-y-4 border-t border-border pt-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium text-main sm:col-span-2">
                  Title
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    disabled={readOnly}
                    required
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main sm:col-span-2">
                  Description (optional)
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={readOnly}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main sm:col-span-2">
                  Instructions shown before starting (optional)
                  <textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    disabled={readOnly}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Pass score (%)
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={passScore}
                    onChange={(e) => setPassScore(e.target.value)}
                    disabled={readOnly}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Max attempts
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(e.target.value)}
                    disabled={readOnly}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Duration (minutes)
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={durationMin}
                    onChange={(e) => setDurationMin(e.target.value)}
                    placeholder="No limit"
                    disabled={readOnly}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Random pool size (draw N questions)
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={poolSize}
                    onChange={(e) => setPoolSize(e.target.value)}
                    placeholder="All questions"
                    disabled={readOnly}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Opens at
                  <input
                    type="datetime-local"
                    value={opensAt}
                    onChange={(e) => setOpensAt(e.target.value)}
                    disabled={readOnly}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Due at
                  <input
                    type="datetime-local"
                    value={dueAt}
                    onChange={(e) => setDueAt(e.target.value)}
                    disabled={readOnly}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main sm:col-span-2">
                  Show results &amp; answer key
                  <select
                    value={showResultsMode}
                    onChange={(e) => setShowResultsMode(e.target.value as QuizShowResultsMode)}
                    disabled={readOnly}
                    className="input mt-1"
                  >
                    <option value="immediately">Immediately after submission</option>
                    <option value="after_due">After due date passes</option>
                    <option value="manual">Manual release by instructor</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 text-sm text-main">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} disabled={readOnly} />
                  Shuffle question order per attempt
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} disabled={readOnly} />
                  Shuffle answer options
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={trackIntegrity} onChange={(e) => setTrackIntegrity(e.target.checked)} disabled={readOnly} />
                  Track integrity events (tab switch, blur, copy/paste)
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={requireFullscreen} onChange={(e) => setRequireFullscreen(e.target.checked)} disabled={readOnly} />
                  Request fullscreen exam mode
                </label>
              </div>

              {!readOnly && (
                <button type="submit" disabled={busy} className="btn text-sm">
                  Save Settings
                </button>
              )}
            </form>
          </details>

          {/* Existing question bank */}
          <section className="space-y-3">
            <div className="card space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                  Search questions
                  <input
                    type="search"
                    value={questionSearch}
                    onChange={(e) => setQuestionSearch(e.target.value)}
                    placeholder="Search question prompts..."
                    className="input mt-1 normal-case tracking-normal"
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                  Question type
                  <select
                    value={questionTypeFilter}
                    onChange={(e) => setQuestionTypeFilter(e.target.value as QuizQuestionType | "all")}
                    className="input mt-1 normal-case tracking-normal"
                  >
                    <option value="all">All types</option>
                    {QUESTION_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                  Difficulty
                  <select
                    value={questionDifficultyFilter}
                    onChange={(e) =>
                      setQuestionDifficultyFilter(e.target.value as "all" | "easy" | "medium" | "hard")
                    }
                    className="input mt-1 normal-case tracking-normal"
                  >
                    <option value="all">All difficulties</option>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                  Topic
                  <select
                    value={questionTopicFilter}
                    onChange={(e) => setQuestionTopicFilter(e.target.value)}
                    className="input mt-1 normal-case tracking-normal"
                  >
                    <option value="">All topics</option>
                    {questionTopics.map((topic) => (
                      <option key={topic} value={topic}>
                        {topic}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted">
                  Showing {filteredQuestions.length} of {quiz.questions.length} questions
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuestionSearch("");
                    setQuestionTypeFilter("all");
                    setQuestionDifficultyFilter("all");
                    setQuestionTopicFilter("");
                  }}
                  className="btn-ghost text-sm"
                >
                  Clear filters
                </button>
              </div>
            </div>
            {filteredQuestions.map(({ question: q, index }) => (
              <div key={q.id} className="card space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      <span className="rounded-full border border-border bg-surface-2 px-2 py-0.5 text-primary">
                        {typeBadgeLabel(q.question_type)}
                      </span>
                      <span>{q.points ?? 1} pt</span>
                      <span>&middot; {q.difficulty ?? "medium"}</span>
                      {q.topic && <span>&middot; {q.topic}</span>}
                    </div>
                    <h3 className="font-medium text-main">
                      {index + 1}. {q.prompt}
                    </h3>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      disabled={busy}
                      className="btn-danger text-xs"
                    >
                      Delete
                    </button>
                  )}
                </div>

                {q.options && q.options.length > 0 && (
                  <ul className="space-y-1.5 text-sm">
                    {q.options.map((opt) => (
                      <li
                        key={opt.id}
                        className={`rounded-lg border px-3 py-1.5 flex items-center justify-between ${
                          opt.is_correct
                            ? "border-success/40 bg-success-subtle/40 text-main font-medium"
                            : "border-border bg-surface-2/40 text-muted"
                        }`}
                      >
                        <span>{opt.label}</span>
                        {opt.is_correct && (
                          <span className="text-[11px] font-bold uppercase text-success">Correct</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {q.question_type === "short_answer" && (
                  <p className="text-xs text-muted">
                    Accepted answers:{" "}
                    {q.answer_key?.accepted?.length
                      ? q.answer_key.accepted.join(", ")
                      : "Manual grading required"}
                  </p>
                )}

                {q.question_type === "numeric" && (
                  <p className="text-xs text-muted">
                    Target: {String(q.answer_key?.value ?? "—")} &plusmn;{" "}
                    {String(q.answer_key?.tolerance ?? 0)} {q.answer_key?.unit ?? ""}
                  </p>
                )}

                {q.question_type === "matching" && q.answer_key?.pairs && (
                  <div className="grid gap-1 text-xs text-muted">
                    {q.answer_key.pairs.map((p, i) => (
                      <div key={i}>
                        <span className="font-medium text-main">{p.left}</span> &rarr; {p.right}
                      </div>
                    ))}
                  </div>
                )}

                {q.question_type === "essay" && q.answer_key?.rubric && (
                  <p className="text-xs text-muted">Rubric: {q.answer_key.rubric}</p>
                )}

                {q.explanation && (
                  <p className="text-xs text-muted border-t border-border/50 pt-2">
                    <span className="font-semibold">Explanation:</span> {q.explanation}
                  </p>
                )}
              </div>
            ))}
            {quiz.questions.length === 0 && (
              <p className="text-sm text-muted">No questions yet. Add your first question below.</p>
            )}
            {quiz.questions.length > 0 && filteredQuestions.length === 0 && (
              <p className="text-sm text-muted">No questions match your filters.</p>
            )}
          </section>

          {/* Add Question Builder (7 types) */}
          {!readOnly && (
            <form onSubmit={handleAddQuestion} className="card space-y-4">
              <h2 className="font-semibold text-main">Add Question to Bank</h2>

              <div className="grid gap-3 sm:grid-cols-4">
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted sm:col-span-2">
                  Question Type
                  <select
                    value={qType}
                    onChange={(e) => setQType(e.target.value as QuizQuestionType)}
                    className="input mt-1 normal-case tracking-normal"
                  >
                    {QUESTION_TYPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                  Points
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={qPoints}
                    onChange={(e) => setQPoints(e.target.value)}
                    className="input mt-1 normal-case"
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                  Difficulty
                  <select
                    value={qDifficulty}
                    onChange={(e) => setQDifficulty(e.target.value as "easy" | "medium" | "hard")}
                    className="input mt-1 normal-case"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </label>
              </div>

              <label className="block text-sm font-medium text-main">
                Prompt
                <textarea
                  rows={2}
                  required
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  placeholder="Write a clear question..."
                  className="input mt-1"
                />
              </label>

              {/* Choice builders */}
              {(qType === "single_choice" || qType === "multi_select") && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                    {qType === "single_choice"
                      ? "Options (select exactly one correct answer)"
                      : "Options (check all correct answers)"}
                  </p>
                  {qOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type={qType === "single_choice" ? "radio" : "checkbox"}
                        name="correct_choice"
                        checked={opt.is_correct}
                        onChange={(e) => {
                          setQOptions((prev) =>
                            prev.map((item, i) =>
                              qType === "single_choice"
                                ? { ...item, is_correct: i === idx }
                                : i === idx
                                  ? { ...item, is_correct: e.target.checked }
                                  : item
                            )
                          );
                        }}
                      />
                      <input
                        className="input flex-1"
                        placeholder={`Option ${idx + 1}${idx < 2 ? " (required)" : " (optional)"}`}
                        value={opt.label}
                        onChange={(e) =>
                          setQOptions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                          )
                        }
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setQOptions((prev) => [...prev, { label: "", is_correct: false }])}
                    className="btn-ghost text-xs"
                  >
                    + Add option
                  </button>
                </div>
              )}

              {qType === "true_false" && (
                <div className="flex items-center gap-6 text-sm text-main">
                  <label className="flex items-center gap-2">
                    <input type="radio" checked={tfCorrect} onChange={() => setTfCorrect(true)} />
                    True is correct
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" checked={!tfCorrect} onChange={() => setTfCorrect(false)} />
                    False is correct
                  </label>
                </div>
              )}

              {qType === "short_answer" && (
                <div className="space-y-3">
                  <label className="block text-sm font-medium text-main">
                    Accepted answers (comma-separated; leave blank for manual grading)
                    <input
                      value={shortAccepted}
                      onChange={(e) => setShortAccepted(e.target.value)}
                      placeholder="e.g. photosynthesis, light reaction"
                      className="input mt-1"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={shortCaseSensitive}
                        onChange={(e) => setShortCaseSensitive(e.target.checked)}
                      />
                      Case sensitive
                    </label>
                    <select
                      value={shortMatchMode}
                      onChange={(e) => setShortMatchMode(e.target.value as "exact" | "contains")}
                      className="input w-auto py-1 text-xs"
                    >
                      <option value="exact">Exact match</option>
                      <option value="contains">Contains phrase</option>
                    </select>
                  </div>
                </div>
              )}

              {qType === "numeric" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block text-sm font-medium text-main">
                    Correct number
                    <input
                      type="number"
                      step="any"
                      required
                      value={numericValue}
                      onChange={(e) => setNumericValue(e.target.value)}
                      className="input mt-1"
                    />
                  </label>
                  <label className="block text-sm font-medium text-main">
                    Tolerance (&plusmn;)
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={numericTolerance}
                      onChange={(e) => setNumericTolerance(e.target.value)}
                      className="input mt-1"
                    />
                  </label>
                  <label className="block text-sm font-medium text-main">
                    Unit (optional)
                    <input
                      value={numericUnit}
                      onChange={(e) => setNumericUnit(e.target.value)}
                      placeholder="e.g. m/s"
                      className="input mt-1"
                    />
                  </label>
                </div>
              )}

              {qType === "essay" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block text-sm font-medium text-main sm:col-span-2">
                    Grading rubric / notes (staff only)
                    <input
                      value={essayRubric}
                      onChange={(e) => setEssayRubric(e.target.value)}
                      placeholder="Key concepts expected..."
                      className="input mt-1"
                    />
                  </label>
                  <label className="block text-sm font-medium text-main">
                    Max words (optional)
                    <input
                      type="number"
                      min={1}
                      value={essayMaxWords}
                      onChange={(e) => setEssayMaxWords(e.target.value)}
                      className="input mt-1"
                    />
                  </label>
                </div>
              )}

              {qType === "matching" && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Matching pairs (right side is automatically shuffled for students)
                  </p>
                  {matchingPairs.map((pair, idx) => (
                    <div key={idx} className="grid gap-2 sm:grid-cols-2">
                      <input
                        className="input"
                        placeholder={`Left item ${idx + 1}`}
                        value={pair.left}
                        onChange={(e) =>
                          setMatchingPairs((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, left: e.target.value } : p))
                          )
                        }
                      />
                      <input
                        className="input"
                        placeholder={`Right match ${idx + 1}`}
                        value={pair.right}
                        onChange={(e) =>
                          setMatchingPairs((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, right: e.target.value } : p))
                          )
                        }
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setMatchingPairs((prev) => [...prev, { left: "", right: "" }])}
                    className="btn-ghost text-xs"
                  >
                    + Add pair
                  </button>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium text-main">
                  Topic tag (optional)
                  <input
                    value={qTopic}
                    onChange={(e) => setQTopic(e.target.value)}
                    placeholder="e.g. Indexing"
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Explanation (shown after release)
                  <input
                    value={qExplanation}
                    onChange={(e) => setQExplanation(e.target.value)}
                    placeholder="Why the answer is correct..."
                    className="input mt-1"
                  />
                </label>
              </div>

              <button type="submit" disabled={busy} className="btn">
                {busy ? "Adding..." : "Add Question"}
              </button>
            </form>
          )}
          <QuizCsvImport quizId={quiz.id} readOnly={readOnly} onImported={refreshQuiz} />
        </div>
      )}

      {/* TAB 2: Attempts & Manual Grading */}
      {tab === "grading" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">
              Review submissions, grade essays or short answers, and override scores.
            </p>
            {!readOnly && (
              <button type="button" onClick={handleRegradeAll} disabled={busy} className="btn-ghost text-xs">
                Regrade Auto Items
              </button>
            )}
          </div>

          {attempts.map((a) => {
            const isExpanded = expandedAttemptId === a.id;
            const draftForAttempt = gradeDrafts[a.id] ?? {};
            return (
              <div key={a.id} className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-main">
                      {a.profiles?.full_name ?? "Student"}{" "}
                      {a.profiles?.user_code && (
                        <span className="text-xs font-mono text-muted">({a.profiles.user_code})</span>
                      )}
                    </p>
                    <p className="text-xs text-muted">
                      Started {formatDateTime(a.started_at)}
                      {a.finished_at ? ` · Finished ${formatDateTime(a.finished_at)}` : ""}
                      {Number(a.integrity_count ?? 0) > 0
                        ? ` · ${a.integrity_count} focus flag(s)`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {a.finished_at ? (
                      <>
                        <span className="font-semibold text-main">{a.score ?? 0}%</span>
                        <StatusBadge
                          status={
                            a.grading_status === "needs_grading"
                              ? "needs_grading"
                              : a.passed
                                ? "graded"
                                : "failed"
                          }
                          size="sm"
                        />
                      </>
                    ) : (
                      <StatusBadge status="in_progress" size="sm" />
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedAttemptId(isExpanded ? null : a.id)}
                      className="btn-ghost text-xs"
                    >
                      {isExpanded ? "Hide" : "Review / Grade"}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="space-y-3 border-t border-border pt-3">
                    {quiz.questions.map((q, idx) => {
                      const ans = a.quiz_answers?.find((x) => x.question_id === q.id);
                      if (!ans) return null;
                      const maxPts = q.points ?? 1;
                      const currentDraft = draftForAttempt[q.id] ?? {
                        earned_points: ans.earned_points !== null && ans.earned_points !== undefined ? String(ans.earned_points) : "0",
                        feedback: ans.feedback ?? "",
                      };

                      return (
                        <div key={q.id} className="rounded-xl border border-border bg-surface-2/30 p-3 space-y-2 text-sm">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="font-medium text-main">
                              {idx + 1}. {q.prompt}
                            </p>
                            <span className="text-xs font-semibold text-muted">
                              {ans.needs_manual_grade ? "Needs manual grade" : `${ans.earned_points ?? 0} / ${maxPts} pt`}
                            </span>
                          </div>
                          <p className="text-xs text-main bg-surface rounded-lg border border-border/60 p-2 whitespace-pre-wrap">
                            <span className="font-semibold text-muted">Response: </span>
                            {formatResponsePreview(q, ans.response_json, ans.option_id)}
                          </p>
                          {!readOnly && (
                            <div className="grid gap-2 sm:grid-cols-4 pt-1">
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                max={maxPts}
                                value={currentDraft.earned_points}
                                onChange={(e) =>
                                  setGradeDrafts((prev) => ({
                                    ...prev,
                                    [a.id]: {
                                      ...(prev[a.id] ?? {}),
                                      [q.id]: { ...currentDraft, earned_points: e.target.value },
                                    },
                                  }))
                                }
                                className="input text-xs"
                                placeholder={`0–${maxPts}`}
                              />
                              <input
                                value={currentDraft.feedback}
                                onChange={(e) =>
                                  setGradeDrafts((prev) => ({
                                    ...prev,
                                    [a.id]: {
                                      ...(prev[a.id] ?? {}),
                                      [q.id]: { ...currentDraft, feedback: e.target.value },
                                    },
                                  }))
                                }
                                className="input text-xs sm:col-span-3"
                                placeholder="Optional feedback for student..."
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {!readOnly && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleSaveAttemptGrades(a)}
                          disabled={busy}
                          className="btn text-xs"
                        >
                          Save Grades &amp; Recompute
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {attempts.length === 0 && (
            <p className="text-sm text-muted">No student attempts recorded yet.</p>
          )}
        </div>
      )}

      {/* TAB 3: Live Exam Monitor */}
      {tab === "monitor" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted">
              Live updates via Realtime (auto-refreshes every 10s).
            </p>
            <button type="button" onClick={() => void refreshMonitor()} className="btn-ghost text-xs">
              Refresh now
            </button>
          </div>

          {monitor && (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="card py-3">
                  <p className="text-xs text-muted">Total Attempts</p>
                  <p className="font-serif text-2xl font-bold text-main">{monitor.summary.total}</p>
                </div>
                <div className="card py-3">
                  <p className="text-xs text-muted">Active Now</p>
                  <p className="font-serif text-2xl font-bold text-primary">{monitor.summary.in_progress}</p>
                </div>
                <div className="card py-3">
                  <p className="text-xs text-muted">Needs Grading</p>
                  <p className="font-serif text-2xl font-bold text-warning">{monitor.summary.needs_grading}</p>
                </div>
                <div className="card py-3">
                  <p className="text-xs text-muted">Integrity Flags</p>
                  <p className="font-serif text-2xl font-bold text-danger">{monitor.summary.flagged}</p>
                </div>
              </div>

              <div className="space-y-2">
                {monitor.attempts.map((m) => (
                  <div key={m.id} className="card flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-main">
                        {m.profiles?.full_name ?? "Student"}{" "}
                        {m.profiles?.user_code && (
                          <span className="font-mono text-xs text-muted">({m.profiles.user_code})</span>
                        )}
                      </p>
                      <p className="text-xs text-muted">
                        Answered {m.answered_count}
                        {m.expires_at && !m.finished_at
                          ? ` · Ends ${formatDateTime(m.expires_at)}`
                          : m.finished_at
                            ? ` · Finished ${formatDateTime(m.finished_at)}`
                            : ""}
                      </p>
                      {m.recent_events.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {m.recent_events.slice(0, 4).map((ev) => (
                            <span
                              key={ev.id}
                              className="rounded-full border border-warning/30 bg-warning-subtle/30 px-2 py-0.5 text-[10px] font-semibold text-warning"
                            >
                              {ev.event_type.replace("_", " ")}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      {m.integrity_count > 0 && (
                        <span className="text-xs font-bold text-danger">
                          {m.integrity_count} flag(s)
                        </span>
                      )}
                      <StatusBadge status={m.grading_status} size="sm" />
                    </div>
                  </div>
                ))}
                {monitor.attempts.length === 0 && (
                  <p className="text-sm text-muted">No attempts started yet.</p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: Accommodations */}
      {tab === "accommodations" && (
        <div className="space-y-5">
          {!readOnly && (
            <form onSubmit={handleSaveAccommodation} className="card space-y-3">
              <h2 className="font-semibold text-main">Grant Student Accommodation</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium text-main sm:col-span-2">
                  Student
                  <select
                    required
                    value={accStudentId}
                    onChange={(e) => setAccStudentId(e.target.value)}
                    className="input mt-1"
                  >
                    <option value="">Select enrolled student...</option>
                    {roster.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} {s.user_code ? `(${s.user_code})` : s.email ? `(${s.email})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium text-main">
                  Extra minutes
                  <input
                    type="number"
                    min={0}
                    max={360}
                    value={accExtraMin}
                    onChange={(e) => setAccExtraMin(e.target.value)}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Extra attempts
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={accExtraAttempts}
                    onChange={(e) => setAccExtraAttempts(e.target.value)}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Extended due date (optional)
                  <input
                    type="datetime-local"
                    value={accExtendedDue}
                    onChange={(e) => setAccExtendedDue(e.target.value)}
                    className="input mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-main">
                  Note (optional)
                  <input
                    value={accNote}
                    onChange={(e) => setAccNote(e.target.value)}
                    placeholder="Reason for accommodation"
                    className="input mt-1"
                  />
                </label>
              </div>
              <button type="submit" disabled={busy} className="btn text-sm">
                Save Accommodation
              </button>
            </form>
          )}

          <div className="space-y-2">
            {accommodations.map((acc) => (
              <div key={acc.student_id} className="card flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-main">
                    {acc.profiles?.full_name ?? "Student"}{" "}
                    {acc.profiles?.user_code && (
                      <span className="font-mono text-xs text-muted">({acc.profiles.user_code})</span>
                    )}
                  </p>
                  <p className="text-xs text-muted">
                    +{acc.extra_minutes} min &middot; +{acc.extra_attempts} attempt(s)
                    {acc.extended_due_at ? ` · Due ${formatDateTime(acc.extended_due_at)}` : ""}
                    {acc.note ? ` · ${acc.note}` : ""}
                  </p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAccommodation(acc.student_id)}
                    className="btn-danger text-xs"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            {accommodations.length === 0 && (
              <p className="text-sm text-muted">No individual accommodations configured.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Item Analysis */}
      {tab === "analysis" && analysis && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card py-3">
              <p className="text-xs text-muted">Finished Attempts</p>
              <p className="font-serif text-2xl font-bold text-main">{analysis.finished_attempts}</p>
            </div>
            <div className="card py-3">
              <p className="text-xs text-muted">Average Score</p>
              <p className="font-serif text-2xl font-bold text-primary">{analysis.average_score}%</p>
            </div>
            <div className="card py-3">
              <p className="text-xs text-muted">Pass Rate</p>
              <p className="font-serif text-2xl font-bold text-success">{analysis.pass_rate}%</p>
            </div>
          </div>

          <div className="space-y-3">
            {analysis.items.map((item, idx) => (
              <div key={item.question_id} className="card space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {typeBadgeLabel(item.question_type)} &middot; {item.difficulty}
                      {item.topic ? ` · ${item.topic}` : ""}
                    </p>
                    <h3 className="font-medium text-main">
                      {idx + 1}. {item.prompt}
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-main">{item.correct_rate}% correct</p>
                    <p className="text-xs text-muted">
                      Avg {item.avg_points} / {item.max_points} pt ({item.responses} resp)
                    </p>
                  </div>
                </div>

                {item.option_distribution.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {item.option_distribution.map((opt) => {
                      const pct =
                        item.responses > 0 ? Math.round((opt.count / item.responses) * 100) : 0;
                      return (
                        <div key={opt.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className={opt.is_correct ? "font-semibold text-success" : "text-muted"}>
                              {opt.label} {opt.is_correct ? "(Correct)" : ""}
                            </span>
                            <span className="font-mono text-muted">
                              {opt.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                            <div
                              className={`h-full rounded-full ${opt.is_correct ? "bg-success" : "bg-primary/50"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
            {analysis.items.length === 0 && (
              <p className="text-sm text-muted">Add questions to inspect item analysis.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
