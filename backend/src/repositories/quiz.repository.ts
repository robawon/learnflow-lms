import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class QuizRepository {
  // Finds a course summary for quiz headers.
  async findCourseSummary(supabase: SupabaseClient, courseId: string) {
    return supabase.from("courses").select("id, title, instructor_id, department_id").eq("id", courseId).single();
  }

  // Lists quizzes for a course with pagination and optional title search.
  async listByCourse(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    let query = supabase
      .from("quizzes")
      .select("*, quiz_questions(count)", { count: "exact" })
      .eq("course_id", courseId)
      .order("due_at", { ascending: true, nullsFirst: false })
      .range(from, to);

    if (params.q) {
      query = query.ilike("title", `%${params.q}%`);
    }

    return query;
  }

  // Lists a student's attempts across a list of quiz IDs.
  async listStudentAttemptsForQuizzes(supabase: SupabaseClient, studentId: string, quizIds: string[]) {
    if (quizIds.length === 0) {
      return { data: [], error: null };
    }
    return supabase
      .from("quiz_attempts")
      .select(
        "id, quiz_id, student_id, score, passed, started_at, finished_at, expires_at, grading_status, earned_points, total_points, integrity_count"
      )
      .eq("student_id", studentId)
      .in("quiz_id", quizIds)
      .order("started_at", { ascending: false });
  }

  // Finds one quiz with its course info.
  async findById(supabase: SupabaseClient, quizId: string) {
    return supabase
      .from("quizzes")
      .select("*, courses(id, title, instructor_id, department_id)")
      .eq("id", quizId)
      .single();
  }

  // Safe student metadata RPC (never exposes question prompts, options, or answer keys before start).
  async getQuizForStudent(supabase: SupabaseClient, quizId: string) {
    return supabase.rpc("get_quiz_for_student", { p_quiz_id: quizId });
  }

  // Staff-only full question list including answer keys & explanations.
  async listQuestionsForStaff(supabase: SupabaseClient, quizId: string) {
    return supabase
      .from("quiz_questions")
      .select(
        "id, quiz_id, prompt, position, question_type, points, explanation, answer_key, topic, difficulty, quiz_options(id, question_id, label, is_correct)"
      )
      .eq("quiz_id", quizId)
      .order("position", { ascending: true });
  }

  // Finds a single question (staff only via RLS).
  async findQuestionById(supabase: SupabaseClient, questionId: string) {
    return supabase
      .from("quiz_questions")
      .select("id, quiz_id, question_type, points")
      .eq("id", questionId)
      .single();
  }

  // Lists paginated attempts for a quiz (staff & dept head).
  async listAllAttempts(
    supabase: SupabaseClient,
    quizId: string,
    params: { page: number; pageSize: number }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    return supabase
      .from("quiz_attempts")
      .select(
        "*, profiles(id, full_name, email, user_code, study_year, section), quiz_answers(question_id, option_id, response_json, is_correct, earned_points, max_points, feedback, needs_manual_grade, graded_by, graded_at)",
        { count: "exact" }
      )
      .eq("quiz_id", quizId)
      .order("started_at", { ascending: false })
      .range(from, to);
  }

  // Fetches all attempts (up to 500) for analysis & CSV export.
  async listAllAttemptsForAnalysis(supabase: SupabaseClient, quizId: string) {
    return supabase
      .from("quiz_attempts")
      .select(
        "id, quiz_id, student_id, score, passed, started_at, finished_at, expires_at, grading_status, earned_points, total_points, auto_score, manual_score, integrity_count, submitted_reason, extra_minutes_applied, profiles(id, full_name, email, user_code, study_year, section), quiz_answers(question_id, option_id, response_json, is_correct, earned_points, max_points, feedback, needs_manual_grade)"
      )
      .eq("quiz_id", quizId)
      .order("started_at", { ascending: false })
      .limit(500);
  }

  // Lists integrity events for a set of attempt IDs.
  async listIntegrityEventsForAttempts(supabase: SupabaseClient, attemptIds: string[]) {
    if (attemptIds.length === 0) {
      return { data: [], error: null };
    }
    return supabase
      .from("quiz_integrity_events")
      .select("id, attempt_id, event_type, metadata, created_at")
      .in("attempt_id", attemptIds)
      .order("created_at", { ascending: false })
      .limit(300);
  }

  // Lists enrolled students for a course (for accommodations picker).
  async listEnrolledStudents(supabase: SupabaseClient, courseId: string) {
    return supabase
      .from("enrollments")
      .select("student_id, status, profiles(id, full_name, email, user_code, study_year, section)")
      .eq("course_id", courseId)
      .in("status", ["active", "completed"])
      .order("enrolled_at", { ascending: true });
  }

  // Lists accommodations configured for a quiz.
  async listAccommodations(supabase: SupabaseClient, quizId: string) {
    return supabase
      .from("quiz_accommodations")
      .select("*, profiles(id, full_name, email, user_code)")
      .eq("quiz_id", quizId)
      .order("updated_at", { ascending: false });
  }

  // Upserts a student accommodation for a quiz.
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
    return supabase
      .from("quiz_accommodations")
      .upsert(
        {
          quiz_id: quizId,
          student_id: payload.student_id,
          extra_minutes: payload.extra_minutes,
          extra_attempts: payload.extra_attempts,
          extended_due_at: payload.extended_due_at ?? null,
          note: payload.note ?? null,
          created_by: actorId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "quiz_id,student_id" }
      )
      .select("*, profiles(id, full_name, email, user_code)")
      .single();
  }

  // Removes a student accommodation from a quiz.
  async deleteAccommodation(supabase: SupabaseClient, quizId: string, studentId: string) {
    return supabase
      .from("quiz_accommodations")
      .delete()
      .eq("quiz_id", quizId)
      .eq("student_id", studentId);
  }

  // Creates a quiz record.
  async createQuiz(supabase: SupabaseClient, courseId: string, payload: Record<string, unknown>) {
    return supabase
      .from("quizzes")
      .insert({
        course_id: courseId,
        ...payload,
      })
      .select("*")
      .single();
  }

  // Updates a quiz record.
  async updateQuiz(supabase: SupabaseClient, quizId: string, payload: Record<string, unknown>) {
    return supabase.from("quizzes").update(payload).eq("id", quizId).select("*").single();
  }

  // Deletes a quiz.
  async deleteQuiz(supabase: SupabaseClient, quizId: string) {
    return supabase.from("quizzes").delete().eq("id", quizId);
  }

  // Counts existing questions in a quiz for default position.
  async countQuestions(supabase: SupabaseClient, quizId: string) {
    return supabase
      .from("quiz_questions")
      .select("id", { count: "exact", head: true })
      .eq("quiz_id", quizId);
  }

  // Creates a quiz question.
  async createQuestion(
    supabase: SupabaseClient,
    quizId: string,
    payload: {
      prompt: string;
      position: number;
      question_type: string;
      points: number;
      explanation?: string | null;
      answer_key: Record<string, unknown>;
      topic?: string | null;
      difficulty: string;
    }
  ) {
    return supabase
      .from("quiz_questions")
      .insert({ quiz_id: quizId, ...payload })
      .select("*")
      .single();
  }

  // Updates an existing quiz question.
  async updateQuestion(
    supabase: SupabaseClient,
    questionId: string,
    payload: Record<string, unknown>
  ) {
    return supabase
      .from("quiz_questions")
      .update(payload)
      .eq("id", questionId)
      .select("*")
      .single();
  }

  // Replaces options for a choice-based question.
  async deleteOptionsForQuestion(supabase: SupabaseClient, questionId: string) {
    return supabase.from("quiz_options").delete().eq("question_id", questionId);
  }

  // Inserts answer options for a quiz question.
  async createOptions(
    supabase: SupabaseClient,
    questionId: string,
    options: Array<{ label: string; is_correct: boolean }>
  ) {
    if (options.length === 0) {
      return { data: [], error: null };
    }
    return supabase
      .from("quiz_options")
      .insert(options.map((o) => ({ question_id: questionId, label: o.label, is_correct: o.is_correct })))
      .select("*");
  }

  // Deletes a quiz question (cascades to options).
  async deleteQuestion(supabase: SupabaseClient, questionId: string) {
    return supabase.from("quiz_questions").delete().eq("id", questionId);
  }

  // Calls atomic RPC to start or resume a quiz attempt.
  async startAttempt(supabase: SupabaseClient, quizId: string) {
    return supabase.rpc("start_quiz_attempt", { p_quiz_id: quizId });
  }

  // Calls safe student payload RPC (never returns answer keys while in progress).
  async getStudentAttemptPayload(supabase: SupabaseClient, attemptId: string) {
    return supabase.rpc("get_student_attempt_payload", { p_attempt_id: attemptId });
  }

  // Calls server-checked autosave RPC.
  async saveAnswer(
    supabase: SupabaseClient,
    attemptId: string,
    questionId: string,
    optionId: string | null,
    responseJson: Record<string, unknown>
  ) {
    return supabase.rpc("save_quiz_answer", {
      p_attempt_id: attemptId,
      p_question_id: questionId,
      p_option_id: optionId,
      p_response_json: responseJson,
    });
  }

  // Calls atomic RPC to submit answers and compute server-side grade.
  async submitAttempt(
    supabase: SupabaseClient,
    attemptId: string,
    answers: Array<{
      question_id: string;
      option_id?: string | null;
      response_json?: Record<string, unknown>;
    }>
  ) {
    return supabase.rpc("submit_quiz_attempt", {
      p_attempt_id: attemptId,
      p_answers: answers,
    });
  }

  // Logs a student integrity event during an active attempt.
  async logIntegrityEvent(
    supabase: SupabaseClient,
    attemptId: string,
    eventType: string,
    metadata: Record<string, unknown>
  ) {
    return supabase.rpc("log_quiz_integrity_event", {
      p_attempt_id: attemptId,
      p_event_type: eventType,
      p_metadata: metadata,
    });
  }

  // Manually grades / overrides answers on an attempt and recomputes totals.
  async gradeAttemptAnswers(
    supabase: SupabaseClient,
    attemptId: string,
    grades: Array<{ question_id: string; earned_points: number; feedback?: string | null }>
  ) {
    return supabase.rpc("grade_quiz_attempt_answers", {
      p_attempt_id: attemptId,
      p_grades: grades,
    });
  }

  // Regrades all auto-gradable answers on finished attempts of a quiz.
  async regradeQuiz(supabase: SupabaseClient, quizId: string) {
    return supabase.rpc("regrade_quiz_attempts", { p_quiz_id: quizId });
  }
}

export const quizRepository = new QuizRepository();
