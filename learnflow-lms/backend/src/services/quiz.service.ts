import type { SupabaseClient } from "@supabase/supabase-js";
import { quizRepository } from "../repositories/quiz.repository";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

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
      Array<{ id: string; score: number | null; passed: boolean | null; finished_at: string | null }>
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
      const myAttempts = attemptsByQuiz.get(String(row.id)) ?? [];
      const finished = myAttempts.filter((a) => a.finished_at !== null);
      const bestScore =
        finished.length > 0
          ? Math.max(...finished.map((a) => Number(a.score ?? 0)))
          : null;
      const passed = finished.some((a) => Boolean(a.passed));
      const inProgress = myAttempts.find((a) => a.finished_at === null) ?? null;

      return {
        ...row,
        question_count: qCountArr?.[0]?.count ?? 0,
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

  // Returns quiz details, questions (stripping is_correct for students), and viewer's attempts.
  async getQuizDetail(
    supabase: SupabaseClient,
    quizId: string,
    viewerId: string,
    role: string
  ) {
    const { data: quiz, error } = await quizRepository.findById(supabase, quizId);
    if (error || !quiz) {
      throw notFound("Quiz not found");
    }

    const isStaff = role === "instructor" || role === "admin";
    const [questionsRes, attemptsRes] = await Promise.all([
      quizRepository.listQuestions(supabase, quizId, isStaff),
      isStaff
        ? Promise.resolve({ data: [], error: null })
        : quizRepository.listMyAttempts(supabase, quizId, viewerId),
    ]);

    if (questionsRes.error) {
      throw mapSupabaseError(questionsRes.error, "Could not load quiz questions");
    }

    const questions = (questionsRes.data ?? []).map((q: Record<string, unknown>) => ({
      ...q,
      options: (q.quiz_options as Array<Record<string, unknown>> | undefined) ?? [],
    }));

    return {
      ...quiz,
      questions,
      my_attempts: attemptsRes.data ?? [],
    };
  }

  // Instructor/Admin: creates a quiz in a course.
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
    const normalized = {
      ...payload,
      opens_at: payload.opens_at ? new Date(payload.opens_at).toISOString() : null,
      due_at: payload.due_at ? new Date(payload.due_at).toISOString() : null,
    };
    const { data, error } = await quizRepository.createQuiz(supabase, courseId, normalized);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create quiz");
    }
    return data;
  }

  // Instructor/Admin: updates quiz metadata.
  async updateQuiz(supabase: SupabaseClient, quizId: string, payload: Record<string, unknown>) {
    const nextPayload = { ...payload };
    if (typeof nextPayload.opens_at === "string" && nextPayload.opens_at.length > 0) {
      nextPayload.opens_at = new Date(nextPayload.opens_at).toISOString();
    }
    if (typeof nextPayload.due_at === "string" && nextPayload.due_at.length > 0) {
      nextPayload.due_at = new Date(nextPayload.due_at).toISOString();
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

  // Instructor/Admin: creates a multiple-choice question with options.
  async addQuestion(
    supabase: SupabaseClient,
    quizId: string,
    payload: {
      prompt: string;
      position?: number;
      options: Array<{ label: string; is_correct: boolean }>;
    }
  ) {
    const { count } = await quizRepository.countQuestions(supabase, quizId);
    const { data: question, error } = await quizRepository.createQuestion(
      supabase,
      quizId,
      payload.prompt,
      payload.position ?? count ?? 0
    );
    if (error || !question) {
      throw mapSupabaseError(error, "Could not add question");
    }

    const { data: options, error: optErr } = await quizRepository.createOptions(
      supabase,
      question.id,
      payload.options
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

  // Instructor/Admin: deletes a question.
  async deleteQuestion(supabase: SupabaseClient, questionId: string) {
    const { error } = await quizRepository.deleteQuestion(supabase, questionId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete question");
    }
  }

  // Student: starts or resumes a quiz attempt via atomic RPC.
  async startAttempt(supabase: SupabaseClient, quizId: string) {
    const { data, error } = await quizRepository.startAttempt(supabase, quizId);
    if (error || !data) {
      throw badRequest(error?.message ?? "Could not start quiz attempt");
    }
    return data;
  }

  // Student: submits quiz answers and grades them via atomic RPC.
  async submitAttempt(
    supabase: SupabaseClient,
    attemptId: string,
    answers: Array<{ question_id: string; option_id: string | null }>
  ) {
    const { data, error } = await quizRepository.submitAttempt(supabase, attemptId, answers);
    if (error || !data) {
      throw badRequest(error?.message ?? "Could not submit quiz attempt");
    }
    return data;
  }

  // Instructor/Admin: lists student attempts for a quiz with pagination.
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
}

export const quizService = new QuizService();
