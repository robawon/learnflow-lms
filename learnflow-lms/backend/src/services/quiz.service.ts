import type { SupabaseClient } from "@supabase/supabase-js";
import { quizRepository } from "../repositories/quiz.repository";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

// Neutralizes CSV formula injection for Excel / LibreOffice / Google Sheets.
function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function normalizeIsoOrNull(val: unknown): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === "") return null;
  if (typeof val === "string") {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

function buildOptionsForType(
  questionType: string,
  options: Array<{ label: string; is_correct: boolean }>,
  answerKey: Record<string, unknown>
): { options: Array<{ label: string; is_correct: boolean }>; answerKey: Record<string, unknown> } {
  if (questionType === "true_false") {
    if (options.length === 2) {
      return { options, answerKey };
    }
    const targetTrue = answerKey.value === true;
    return {
      options: [
        { label: "True", is_correct: targetTrue },
        { label: "False", is_correct: !targetTrue },
      ],
      answerKey: { value: targetTrue },
    };
  }
  if (questionType === "single_choice" || questionType === "multi_select") {
    return { options, answerKey: {} };
  }
  return { options: [], answerKey };
}

export class QuizService {
  // Lists quizzes in a course with question counts and student attempt summaries.
  async listByCourse(
    supabase: SupabaseClient,
    courseId: string,
    viewerId: string,
    role: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const [courseRes, listRes] = await Promise.all([
      quizRepository.findCourseSummary(supabase, courseId),
      quizRepository.listByCourse(supabase, courseId, params),
    ]);

    if (courseRes.error || !courseRes.data) {
      throw notFound("Course not found");
    }
    if (listRes.error) {
      throw mapSupabaseError(listRes.error, "Could not load quizzes");
    }

    const items = listRes.data ?? [];
    const quizIds = items.map((q: { id: string }) => q.id);
    const attemptsByQuiz = new Map<
      string,
      Array<{
        id: string;
        score: number | null;
        passed: boolean | null;
        finished_at: string | null;
        grading_status?: string | null;
      }>
    >();

    if (role === "student" && quizIds.length > 0) {
      const { data: attempts } = await quizRepository.listStudentAttemptsForQuizzes(
        supabase,
        viewerId,
        quizIds
      );
      for (const a of attempts ?? []) {
        const list = attemptsByQuiz.get(a.quiz_id) ?? [];
        list.push(a);
        attemptsByQuiz.set(a.quiz_id, list);
      }
    }

    const enriched = items.map((row: Record<string, unknown>) => {
      const qCountArr = row.quiz_questions as Array<{ count: number }> | undefined;
      const rawCount = qCountArr?.[0]?.count ?? 0;
      const poolSize = typeof row.pool_size === "number" ? row.pool_size : null;
      const myAttempts = attemptsByQuiz.get(String(row.id)) ?? [];
      const finished = myAttempts.filter((a) => a.finished_at !== null);
      const isManualHidden =
        row.show_results_mode === "manual" && !row.results_released_at;
      const visibleFinished = isManualHidden ? [] : finished;
      const bestScore =
        visibleFinished.length > 0
          ? Math.max(...visibleFinished.map((a) => Number(a.score ?? 0)))
          : null;
      const passed = visibleFinished.some((a) => Boolean(a.passed));
      const inProgress = myAttempts.find((a) => a.finished_at === null) ?? null;

      return {
        ...row,
        question_count: poolSize ? Math.min(poolSize, rawCount) : rawCount,
        bank_count: rawCount,
        attempts_used: myAttempts.length,
        best_score: bestScore,
        passed,
        in_progress_attempt_id: inProgress?.id ?? null,
      };
    });

    return {
      course: courseRes.data,
      data: enriched,
      meta: buildPaginationMeta(params.page, params.pageSize, listRes.count ?? items.length),
    };
  }

  // Returns quiz details: students strictly receive metadata via safe RPC (NO questions or answer keys before start).
  async getQuizDetail(
    supabase: SupabaseClient,
    quizId: string,
    _viewerId: string,
    role: string
  ) {
    const isStaff = role === "instructor" || role === "admin" || role === "department_head";

    if (!isStaff) {
      const { data, error } = await quizRepository.getQuizForStudent(supabase, quizId);
      if (error || !data) {
        throw notFound(error?.message ?? "Quiz not found");
      }
      return data;
    }

    const [quizRes, questionsRes] = await Promise.all([
      quizRepository.findById(supabase, quizId),
      quizRepository.listQuestionsForStaff(supabase, quizId),
    ]);

    if (quizRes.error || !quizRes.data) {
      throw notFound("Quiz not found");
    }
    if (questionsRes.error) {
      throw mapSupabaseError(questionsRes.error, "Could not load quiz questions");
    }

    const questions = (questionsRes.data ?? []).map((q: Record<string, unknown>) => ({
      ...q,
      options: (q.quiz_options as Array<Record<string, unknown>> | undefined) ?? [],
    }));

    return {
      ...quizRes.data,
      questions,
      my_attempts: [],
    };
  }

  // Instructor/Admin: creates a quiz in a course.
  async createQuiz(
    supabase: SupabaseClient,
    courseId: string,
    payload: Record<string, unknown>
  ) {
    const normalized: Record<string, unknown> = {
      lesson_id: payload.lesson_id ?? null,
      title: payload.title,
      description: payload.description ?? null,
      instructions: payload.instructions ?? null,
      opens_at: normalizeIsoOrNull(payload.opens_at) ?? null,
      due_at: normalizeIsoOrNull(payload.due_at) ?? null,
      duration_min: payload.duration_min ?? null,
      pass_score: payload.pass_score ?? 50,
      max_attempts: payload.max_attempts ?? 1,
      shuffle: payload.shuffle ?? true,
      shuffle_options: payload.shuffle_options ?? true,
      pool_size: payload.pool_size ?? null,
      show_results_mode: payload.show_results_mode ?? "immediately",
      require_fullscreen: payload.require_fullscreen ?? false,
      track_integrity: payload.track_integrity ?? false,
    };

    const { data, error } = await quizRepository.createQuiz(supabase, courseId, normalized);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create quiz");
    }
    return data;
  }

  // Instructor/Admin: updates quiz settings (and optionally releases manual-mode results).
  async updateQuiz(supabase: SupabaseClient, quizId: string, payload: Record<string, unknown>) {
    const nextPayload: Record<string, unknown> = { ...payload };
    delete nextPayload.release_results;

    if ("opens_at" in payload) nextPayload.opens_at = normalizeIsoOrNull(payload.opens_at);
    if ("due_at" in payload) nextPayload.due_at = normalizeIsoOrNull(payload.due_at);

    if (payload.release_results === true) {
      nextPayload.results_released_at = new Date().toISOString();
    } else if (payload.release_results === false) {
      nextPayload.results_released_at = null;
    }

    const { data, error } = await quizRepository.updateQuiz(supabase, quizId, nextPayload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update quiz");
    }
    return data;
  }

  // Instructor/Admin: deletes a quiz.
  async deleteQuiz(supabase: SupabaseClient, quizId: string) {
    const { error } = await quizRepository.deleteQuiz(supabase, quizId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete quiz");
    }
  }

  // Instructor/Admin: creates a question of any supported type.
  async addQuestion(
    supabase: SupabaseClient,
    quizId: string,
    payload: {
      prompt: string;
      question_type: string;
      position?: number;
      points: number;
      explanation?: string | null;
      topic?: string | null;
      difficulty: string;
      options: Array<{ label: string; is_correct: boolean }>;
      answer_key: Record<string, unknown>;
    }
  ) {
    const { count } = await quizRepository.countQuestions(supabase, quizId);
    const built = buildOptionsForType(
      payload.question_type,
      payload.options ?? [],
      payload.answer_key ?? {}
    );

    const { data: question, error } = await quizRepository.createQuestion(supabase, quizId, {
      prompt: payload.prompt,
      position: payload.position ?? count ?? 0,
      question_type: payload.question_type,
      points: payload.points,
      explanation: payload.explanation ?? null,
      answer_key: built.answerKey,
      topic: payload.topic ?? null,
      difficulty: payload.difficulty,
    });
    if (error || !question) {
      throw mapSupabaseError(error, "Could not add question");
    }

    const { data: options, error: optErr } = await quizRepository.createOptions(
      supabase,
      question.id,
      built.options
    );
    if (optErr) {
      await quizRepository.deleteQuestion(supabase, question.id);
      throw mapSupabaseError(optErr, "Could not save question options");
    }

    return {
      ...question,
      options: options ?? [],
    };
  }

  // Instructor/Admin: updates a question and replaces its options if choice-based.
  async updateQuestion(
    supabase: SupabaseClient,
    questionId: string,
    payload: {
      prompt: string;
      question_type: string;
      position?: number;
      points: number;
      explanation?: string | null;
      topic?: string | null;
      difficulty: string;
      options: Array<{ label: string; is_correct: boolean }>;
      answer_key: Record<string, unknown>;
    }
  ) {
    const { data: existing, error: findErr } = await quizRepository.findQuestionById(
      supabase,
      questionId
    );
    if (findErr || !existing) {
      throw notFound("Question not found");
    }

    const built = buildOptionsForType(
      payload.question_type,
      payload.options ?? [],
      payload.answer_key ?? {}
    );

    const updateFields: Record<string, unknown> = {
      prompt: payload.prompt,
      question_type: payload.question_type,
      points: payload.points,
      explanation: payload.explanation ?? null,
      answer_key: built.answerKey,
      topic: payload.topic ?? null,
      difficulty: payload.difficulty,
    };
    if (payload.position !== undefined) {
      updateFields.position = payload.position;
    }

    const { data: updated, error } = await quizRepository.updateQuestion(
      supabase,
      questionId,
      updateFields
    );
    if (error || !updated) {
      throw mapSupabaseError(error, "Could not update question");
    }

    await quizRepository.deleteOptionsForQuestion(supabase, questionId);
    const { data: options, error: optErr } = await quizRepository.createOptions(
      supabase,
      questionId,
      built.options
    );
    if (optErr) {
      throw mapSupabaseError(optErr, "Could not save updated options");
    }

    return { ...updated, options: options ?? [] };
  }

  // Instructor/Admin: deletes a question.
  async deleteQuestion(supabase: SupabaseClient, questionId: string) {
    const { error } = await quizRepository.deleteQuestion(supabase, questionId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete question");
    }
  }

  // Student: starts or resumes a quiz attempt via atomic RPC and returns safe attempt payload.
  async startAttempt(supabase: SupabaseClient, quizId: string) {
    const { data: attempt, error } = await quizRepository.startAttempt(supabase, quizId);
    if (error || !attempt) {
      throw badRequest(error?.message ?? "Could not start quiz attempt");
    }
    const { data: payload, error: payloadErr } = await quizRepository.getStudentAttemptPayload(
      supabase,
      attempt.id
    );
    if (payloadErr || !payload) {
      throw badRequest(payloadErr?.message ?? "Could not load attempt questions");
    }
    return payload;
  }

  // Student: retrieves their own attempt payload (no answer keys while in progress).
  async getAttemptPayload(supabase: SupabaseClient, attemptId: string) {
    const { data, error } = await quizRepository.getStudentAttemptPayload(supabase, attemptId);
    if (error || !data) {
      throw notFound(error?.message ?? "Quiz attempt not found");
    }
    return data;
  }

  // Student: autosaves one answer (server-checked timer).
  async saveAnswer(
    supabase: SupabaseClient,
    attemptId: string,
    payload: {
      question_id: string;
      option_id?: string | null;
      response_json?: Record<string, unknown>;
    }
  ) {
    const { data, error } = await quizRepository.saveAnswer(
      supabase,
      attemptId,
      payload.question_id,
      payload.option_id ?? null,
      payload.response_json ?? {}
    );
    if (error) {
      throw badRequest(error.message || "Could not save answer");
    }
    return data;
  }

  // Student: submits quiz answers and grades them via atomic RPC.
  async submitAttempt(
    supabase: SupabaseClient,
    attemptId: string,
    answers: Array<{
      question_id: string;
      option_id?: string | null;
      response_json?: Record<string, unknown>;
    }>
  ) {
    const { data: graded, error } = await quizRepository.submitAttempt(supabase, attemptId, answers);
    if (error || !graded) {
      throw badRequest(error?.message ?? "Could not submit quiz attempt");
    }
    const { data: payload } = await quizRepository.getStudentAttemptPayload(supabase, attemptId);
    return payload ?? { attempt: graded };
  }

  // Student: logs an integrity monitoring event during an active attempt.
  async logIntegrityEvent(
    supabase: SupabaseClient,
    attemptId: string,
    eventType: string,
    metadata: Record<string, unknown>
  ) {
    const { data, error } = await quizRepository.logIntegrityEvent(
      supabase,
      attemptId,
      eventType,
      metadata
    );
    if (error) {
      throw badRequest(error.message || "Could not record event");
    }
    return data;
  }

  // Staff/Dept Head: lists student attempts for a quiz with pagination.
  async listAttempts(
    supabase: SupabaseClient,
    quizId: string,
    params: { page: number; pageSize: number }
  ) {
    const { data, count, error } = await quizRepository.listAllAttempts(supabase, quizId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load quiz attempts");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Staff/Dept Head: live monitor snapshot of active & recent attempts + integrity events.
  async getMonitorSnapshot(supabase: SupabaseClient, quizId: string) {
    const { data: attempts, error } = await quizRepository.listAllAttemptsForAnalysis(supabase, quizId);
    if (error) {
      throw mapSupabaseError(error, "Could not load exam monitor");
    }

    const rows = attempts ?? [];
    const attemptIds = rows.map((a: { id: string }) => a.id);
    const eventsRes = await quizRepository.listIntegrityEventsForAttempts(supabase, attemptIds);
    const events = eventsRes.data ?? [];

    const eventsByAttempt = new Map<string, Array<Record<string, unknown>>>();
    for (const ev of events) {
      const list = eventsByAttempt.get(ev.attempt_id) ?? [];
      list.push(ev);
      eventsByAttempt.set(ev.attempt_id, list);
    }

    const enriched = rows.map((a: Record<string, unknown>) => {
      const answers = (a.quiz_answers as Array<{ response_json?: Record<string, unknown>; option_id?: string | null }>) ?? [];
      const answeredCount = answers.filter(
        (ans) =>
          Boolean(ans.option_id) ||
          (ans.response_json && Object.keys(ans.response_json).length > 0)
      ).length;
      const attemptEvents = eventsByAttempt.get(String(a.id)) ?? [];

      return {
        id: a.id,
        student_id: a.student_id,
        profiles: a.profiles,
        grading_status: a.grading_status,
        started_at: a.started_at,
        finished_at: a.finished_at,
        expires_at: a.expires_at,
        score: a.score,
        passed: a.passed,
        answered_count: answeredCount,
        integrity_count: a.integrity_count ?? 0,
        recent_events: attemptEvents.slice(0, 10),
        submitted_reason: a.submitted_reason,
      };
    });

    const inProgressCount = enriched.filter((a) => !a.finished_at).length;
    const needsGradingCount = enriched.filter((a) => a.grading_status === "needs_grading").length;
    const flaggedCount = enriched.filter((a) => Number(a.integrity_count) > 0).length;

    return {
      summary: {
        total: enriched.length,
        in_progress: inProgressCount,
        needs_grading: needsGradingCount,
        flagged: flaggedCount,
      },
      attempts: enriched,
      server_now: new Date().toISOString(),
    };
  }

  // Staff/Dept Head: per-question item analysis.
  async getItemAnalysis(supabase: SupabaseClient, quizId: string) {
    const [quizRes, qRes, aRes] = await Promise.all([
      quizRepository.findById(supabase, quizId),
      quizRepository.listQuestionsForStaff(supabase, quizId),
      quizRepository.listAllAttemptsForAnalysis(supabase, quizId),
    ]);

    if (quizRes.error || !quizRes.data) throw notFound("Quiz not found");
    if (qRes.error) throw mapSupabaseError(qRes.error, "Could not load questions");
    if (aRes.error) throw mapSupabaseError(aRes.error, "Could not load attempts");

    const finishedAttempts = (aRes.data ?? []).filter((a: { finished_at: string | null }) => a.finished_at !== null);
    const totalAttempts = finishedAttempts.length;
    const avgScore =
      totalAttempts > 0
        ? Math.round(
            (finishedAttempts.reduce((sum: number, a: { score: number | null }) => sum + Number(a.score ?? 0), 0) /
              totalAttempts) *
              10
          ) / 10
        : 0;
    const passCount = finishedAttempts.filter((a: { passed: boolean | null }) => Boolean(a.passed)).length;

    const items = (qRes.data ?? []).map((q: Record<string, unknown>) => {
      const qid = String(q.id);
      const maxPts = Number(q.points ?? 1);
      const options = (q.quiz_options as Array<{ id: string; label: string; is_correct: boolean }>) ?? [];
      const optionCounts = new Map<string, number>();
      let responses = 0;
      let correct = 0;
      let earnedSum = 0;

      for (const att of finishedAttempts) {
        const ansList = (att.quiz_answers as Array<{
          question_id: string;
          option_id: string | null;
          response_json?: { option_ids?: string[] };
          is_correct: boolean | null;
          earned_points: number | null;
        }>) ?? [];
        const ans = ansList.find((x) => x.question_id === qid);
        if (!ans) continue;
        responses += 1;
        if (ans.is_correct) correct += 1;
        earnedSum += Number(ans.earned_points ?? 0);

        if (ans.option_id) {
          optionCounts.set(ans.option_id, (optionCounts.get(ans.option_id) ?? 0) + 1);
        }
        if (Array.isArray(ans.response_json?.option_ids)) {
          for (const oid of ans.response_json.option_ids) {
            optionCounts.set(oid, (optionCounts.get(oid) ?? 0) + 1);
          }
        }
      }

      return {
        question_id: qid,
        prompt: String(q.prompt),
        question_type: String(q.question_type ?? "single_choice"),
        topic: q.topic ?? null,
        difficulty: q.difficulty ?? "medium",
        max_points: maxPts,
        responses,
        correct_count: correct,
        correct_rate: responses > 0 ? Math.round((correct / responses) * 1000) / 10 : 0,
        avg_points: responses > 0 ? Math.round((earnedSum / responses) * 100) / 100 : 0,
        option_distribution: options.map((opt) => ({
          id: opt.id,
          label: opt.label,
          is_correct: opt.is_correct,
          count: optionCounts.get(opt.id) ?? 0,
        })),
      };
    });

    return {
      quiz_id: quizId,
      finished_attempts: totalAttempts,
      average_score: avgScore,
      pass_rate: totalAttempts > 0 ? Math.round((passCount / totalAttempts) * 1000) / 10 : 0,
      items,
    };
  }

  // Staff/Dept Head: formula-injection-safe CSV export of attempts.
  async exportCsv(supabase: SupabaseClient, quizId: string) {
    const [quizRes, aRes] = await Promise.all([
      quizRepository.findById(supabase, quizId),
      quizRepository.listAllAttemptsForAnalysis(supabase, quizId),
    ]);
    if (quizRes.error || !quizRes.data) throw notFound("Quiz not found");
    if (aRes.error) throw mapSupabaseError(aRes.error, "Could not export quiz results");

    const headers = [
      "Student Name",
      "ID Code",
      "Email",
      "Year",
      "Section",
      "Status",
      "Score (%)",
      "Earned Points",
      "Total Points",
      "Passed",
      "Integrity Flags",
      "Extra Minutes",
      "Started At",
      "Finished At",
      "Submitted Reason",
    ];

    const lines = [headers.map(escapeCsvCell).join(",")];
    for (const a of aRes.data ?? []) {
      const p = (Array.isArray(a.profiles) ? a.profiles[0] : a.profiles) as {
        full_name?: string;
        user_code?: string;
        email?: string;
        study_year?: string;
        section?: string;
      } | null;
      lines.push(
        [
          p?.full_name ?? "",
          p?.user_code ?? "",
          p?.email ?? "",
          p?.study_year ?? "",
          p?.section ?? "",
          a.grading_status ?? "",
          a.score ?? "",
          a.earned_points ?? "",
          a.total_points ?? "",
          a.passed === null ? "" : a.passed ? "Yes" : "No",
          a.integrity_count ?? 0,
          a.extra_minutes_applied ?? 0,
          a.started_at ?? "",
          a.finished_at ?? "",
          a.submitted_reason ?? "",
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }

    const safeSlug = String(quizRes.data.title ?? "quiz")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "quiz";

    return {
      filename: `${safeSlug}-results.csv`,
      csv: lines.join("\r\n"),
    };
  }

  // Instructor/Admin: manually grade / override answers on an attempt.
  async manualGradeAttempt(
    supabase: SupabaseClient,
    attemptId: string,
    grades: Array<{ question_id: string; earned_points: number; feedback?: string | null }>
  ) {
    const { data, error } = await quizRepository.gradeAttemptAnswers(supabase, attemptId, grades);
    if (error || !data) {
      throw badRequest(error?.message ?? "Could not save grades");
    }
    return data;
  }

  // Instructor/Admin: regrade all finished attempts against current answer keys.
  async regradeQuiz(supabase: SupabaseClient, quizId: string) {
    const { data, error } = await quizRepository.regradeQuiz(supabase, quizId);
    if (error) {
      throw badRequest(error.message || "Could not regrade attempts");
    }
    return data;
  }

  // Staff/Dept Head: lists accommodations and enrolled students for a quiz.
  async listAccommodations(supabase: SupabaseClient, quizId: string) {
    const { data: quiz, error: quizErr } = await quizRepository.findById(supabase, quizId);
    if (quizErr || !quiz) throw notFound("Quiz not found");

    const [accommRes, rosterRes] = await Promise.all([
      quizRepository.listAccommodations(supabase, quizId),
      quizRepository.listEnrolledStudents(supabase, quiz.course_id),
    ]);
    if (accommRes.error) throw mapSupabaseError(accommRes.error, "Could not load accommodations");

    return {
      accommodations: accommRes.data ?? [],
      students: (rosterRes.data ?? []).map((r: Record<string, unknown>) => {
        const prof = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
        return prof;
      }).filter(Boolean),
    };
  }

  // Instructor/Admin: upserts an accommodation for a student.
  async upsertAccommodation(
    supabase: SupabaseClient,
    quizId: string,
    actorId: string,
    payload: {
      student_id: string;
      extra_minutes: number;
      extra_attempts: number;
      extended_due_at?: string | null;
      note?: string | null;
    }
  ) {
    const { data, error } = await quizRepository.upsertAccommodation(supabase, quizId, actorId, {
      ...payload,
      extended_due_at: normalizeIsoOrNull(payload.extended_due_at) ?? null,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not save accommodation");
    }
    return data;
  }

  // Instructor/Admin: removes a student accommodation.
  async deleteAccommodation(supabase: SupabaseClient, quizId: string, studentId: string) {
    const { error } = await quizRepository.deleteAccommodation(supabase, quizId, studentId);
    if (error) {
      throw mapSupabaseError(error, "Could not remove accommodation");
    }
  }
}

export const quizService = new QuizService();
