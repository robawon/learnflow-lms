import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaginationRange } from "../utils/pagination";

export class QuizRepository {
  // Finds a course summary for quiz headers.
  async findCourseSummary(supabase: SupabaseClient, courseId: string) {
    return supabase.from("courses").select("id, title, instructor_id").eq("id", courseId).single();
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
      .select("*")
      .eq("student_id", studentId)
      .in("quiz_id", quizIds)
      .order("started_at", { ascending: false });
  }

  // Finds one quiz with its course info.
  async findById(supabase: SupabaseClient, quizId: string) {
    return supabase
      .from("quizzes")
      .select("*, courses(id, title, instructor_id)")
      .eq("id", quizId)
      .single();
  }

  // Lists quiz questions and options (either with or without is_correct depending on caller).
  async listQuestions(supabase: SupabaseClient, quizId: string, includeCorrect: boolean) {
    const optionFields = includeCorrect ? "id, question_id, label, is_correct" : "id, question_id, label";
    return supabase
      .from("quiz_questions")
      .select(`id, quiz_id, prompt, position, quiz_options(${optionFields})`)
      .eq("quiz_id", quizId)
      .order("position", { ascending: true });
  }

  // Lists a student's attempts and saved answers for a quiz.
  async listMyAttempts(supabase: SupabaseClient, quizId: string, studentId: string) {
    return supabase
      .from("quiz_attempts")
      .select("*, quiz_answers(question_id, option_id)")
      .eq("quiz_id", quizId)
      .eq("student_id", studentId)
      .order("started_at", { ascending: false });
  }

  // Lists paginated attempts for a quiz (instructor/admin).
  async listAllAttempts(
    supabase: SupabaseClient,
    quizId: string,
    params: { page: number; pageSize: number }
  ) {
    const { from, to } = getPaginationRange(params.page, params.pageSize);
    return supabase
      .from("quiz_attempts")
      .select("*, profiles(id, full_name, email)", { count: "exact" })
      .eq("quiz_id", quizId)
      .order("started_at", { ascending: false })
      .range(from, to);
  }

  // Creates a quiz record.
  async createQuiz(
    supabase: SupabaseClient,
    courseId: string,
    payload: {
      lesson_id?: string | null;
      title: string;
      opens_at?: string | null;
      due_at?: string | null;
      duration_min?: number | null;
      pass_score?: number;
      max_attempts?: number;
      shuffle?: boolean;
    }
  ) {
    return supabase
      .from("quizzes")
      .insert({
        course_id: courseId,
        lesson_id: payload.lesson_id ?? null,
        title: payload.title,
        opens_at: payload.opens_at ?? null,
        due_at: payload.due_at ?? null,
        duration_min: payload.duration_min ?? null,
        pass_score: payload.pass_score ?? 50,
        max_attempts: payload.max_attempts ?? 1,
        shuffle: payload.shuffle ?? true,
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
    prompt: string,
    position: number
  ) {
    return supabase
      .from("quiz_questions")
      .insert({ quiz_id: quizId, prompt, position })
      .select("*")
      .single();
  }

  // Inserts answer options for a quiz question.
  async createOptions(
    supabase: SupabaseClient,
    questionId: string,
    options: Array<{ label: string; is_correct: boolean }>
  ) {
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

  // Calls atomic RPC to submit answers and compute server-side grade.
  async submitAttempt(
    supabase: SupabaseClient,
    attemptId: string,
    answers: Array<{ question_id: string; option_id: string | null }>
  ) {
    return supabase.rpc("submit_quiz_attempt", {
      p_attempt_id: attemptId,
      p_answers: answers,
    });
  }
}

export const quizRepository = new QuizRepository();
