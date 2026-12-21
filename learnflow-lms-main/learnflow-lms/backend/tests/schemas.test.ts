import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  attachMaterialSchema,
  createAvailabilitySchema,
  finishSessionSchema,
  suggestMethodSchema,
} from "../src/schemas/planner.schema";
import { createQuizQuestionSchema } from "../src/schemas/quiz.schema";
import { AppError, mapSupabaseError } from "../src/utils/errors";
import { buildPaginationMeta, getPaginationRange } from "../src/utils/pagination";

describe("Backend Zod Validation Schemas", () => {
  it("requires exactly one material reference when attaching to a study session", () => {
    assert.equal(attachMaterialSchema.safeParse({}).success, false);
    assert.equal(
      attachMaterialSchema.safeParse({
        material_id: "11111111-1111-4111-8111-111111111111",
        personal_material_id: "22222222-2222-4222-8222-222222222222",
      }).success,
      false
    );
    assert.equal(
      attachMaterialSchema.safeParse({
        material_id: "11111111-1111-4111-8111-111111111111",
      }).success,
      true
    );
  });

  it("enforces end_time > start_time and weekday bounds on study availability", () => {
    assert.equal(
      createAvailabilitySchema.safeParse({ weekday: 7, start_time: "09:00", end_time: "10:00" }).success,
      false
    );
    assert.equal(
      createAvailabilitySchema.safeParse({ weekday: 2, start_time: "14:00", end_time: "13:00" }).success,
      false
    );
    assert.equal(
      createAvailabilitySchema.safeParse({ weekday: 2, start_time: "14:00", end_time: "16:30" }).success,
      true
    );
  });

  it("requires at least two options and one correct answer on quiz questions", () => {
    assert.equal(
      createQuizQuestionSchema.safeParse({
        prompt: "What is 2 + 2?",
        options: [{ label: "4", is_correct: true }],
      }).success,
      false
    );
    assert.equal(
      createQuizQuestionSchema.safeParse({
        prompt: "What is 2 + 2?",
        options: [
          { label: "3", is_correct: false },
          { label: "5", is_correct: false },
        ],
      }).success,
      false
    );
    assert.equal(
      createQuizQuestionSchema.safeParse({
        prompt: "What is 2 + 2?",
        options: [
          { label: "4", is_correct: true },
          { label: "5", is_correct: false },
        ],
      }).success,
      true
    );
  });

  it("coerces valid finishSession and suggestMethod inputs", () => {
    const finish = finishSessionSchema.parse({ actual_minutes: "45", rating: "5" });
    assert.equal(finish.actual_minutes, 45);
    assert.equal(finish.outcome, "completed");
    assert.equal(finish.rating, 5);

    const suggest = suggestMethodSchema.parse({ sessionMinutes: "30" });
    assert.equal(suggest.courseKind, "theory");
    assert.equal(suggest.sessionMinutes, 30);
    assert.equal(suggest.top, 3);
  });
});

describe("Pagination & Error Helpers", () => {
  it("clamps pagination range safely", () => {
    assert.deepEqual(getPaginationRange(0, 500), {
      page: 1,
      pageSize: 100,
      from: 0,
      to: 99,
    });
    assert.deepEqual(buildPaginationMeta(2, 20, 45), {
      page: 2,
      pageSize: 20,
      total: 45,
      totalPages: 3,
    });
  });

  it("maps Supabase RLS and conflict errors to structured AppError instances", () => {
    const rls = mapSupabaseError({ code: "42501", message: "new row violates row-level security" });
    assert.ok(rls instanceof AppError);
    assert.equal(rls.statusCode, 403);
    assert.equal(rls.code, "FORBIDDEN");

    const dup = mapSupabaseError({ code: "23505", message: "duplicate key value" });
    assert.equal(dup.statusCode, 409);
    assert.equal(dup.code, "CONFLICT");
  });
});
