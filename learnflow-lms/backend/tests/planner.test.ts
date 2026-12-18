import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ruleMatches,
  scoreAndRankMethods,
  type StudyMethodRecord,
  type StudyMethodRuleRecord,
} from "../src/services/planner.service";

const METHODS: StudyMethodRecord[] = [
  {
    id: 1,
    slug: "spaced-repetition",
    name: "Spaced Repetition",
    description: "Review over increasing intervals.",
    best_for: "Long-term retention",
    steps: ["Step 1", "Step 2"],
    min_minutes: 25,
  },
  {
    id: 2,
    slug: "pomodoro",
    name: "Pomodoro Focus",
    description: "25-minute blocks.",
    best_for: "Getting started",
    steps: ["Set timer"],
    min_minutes: 20,
  },
  {
    id: 3,
    slug: "feynman",
    name: "Feynman Technique",
    description: "Teach concepts simply.",
    best_for: "Deep conceptual clarity",
    steps: ["Explain simply"],
    min_minutes: 45,
  },
  {
    id: 4,
    slug: "active-recall",
    name: "Active Recall",
    description: "Self-testing without notes.",
    best_for: "Exam preparation",
    steps: ["Close notes", "Recall"],
    min_minutes: 20,
  },
];

const RULES: StudyMethodRuleRecord[] = [
  {
    id: 1,
    method_id: 3,
    course_kind: "theory",
    assessment: null,
    max_days_left: null,
    min_days_left: null,
    max_confidence: 3,
    max_last_score: null,
    min_session_min: 45,
    weight: 4,
    reason: "Teaching difficult theory reveals gaps quickly.",
  },
  {
    id: 2,
    method_id: 1,
    course_kind: null,
    assessment: "midterm",
    max_days_left: 7,
    min_days_left: 2,
    max_confidence: null,
    max_last_score: null,
    min_session_min: null,
    weight: 3,
    reason: "Midterms in 2-7 days benefit from spaced intervals.",
  },
  {
    id: 3,
    method_id: 1,
    course_kind: null,
    assessment: null,
    max_days_left: null,
    min_days_left: null,
    max_confidence: 2,
    max_last_score: 70,
    min_session_min: null,
    weight: 5,
    reason: "Low quiz score & confidence benefit from spaced practice.",
  },
];

describe("Study Method Rule Engine", () => {
  it("matches rules when all non-null conditions are satisfied", () => {
    const matches = ruleMatches(RULES[0], {
      courseKind: "theory",
      assessment: "quiz",
      daysLeft: 4,
      confidence: 3,
      lastQuizScore: null,
      sessionMinutes: 45,
    });
    assert.equal(matches, true);
  });

  it("rejects rules requiring null input fields when values are not provided", () => {
    const matches = ruleMatches(RULES[1], {
      courseKind: "theory",
      assessment: "midterm",
      daysLeft: null,
      confidence: 3,
      lastQuizScore: null,
      sessionMinutes: 60,
    });
    assert.equal(matches, false);
  });

  it("sums weights per method and ranks highest score first", () => {
    const ranked = scoreAndRankMethods(
      {
        courseKind: "theory",
        assessment: "midterm",
        daysLeft: 4,
        confidence: 2,
        lastQuizScore: 65,
        sessionMinutes: 60,
      },
      RULES,
      METHODS
    );

    assert.equal(ranked.length, 2);
    assert.equal(ranked[0].method.slug, "spaced-repetition");
    assert.equal(ranked[0].score, 8);
    assert.equal(ranked[0].reasons.length, 2);
    assert.equal(ranked[1].method.slug, "feynman");
  });

  it("skips methods whose min_minutes exceed sessionMinutes", () => {
    const ranked = scoreAndRankMethods(
      {
        courseKind: "theory",
        assessment: "none",
        daysLeft: null,
        confidence: 2,
        lastQuizScore: null,
        sessionMinutes: 25,
      },
      RULES,
      METHODS
    );

    assert.equal(ranked[0].method.slug, "active-recall");
    assert.equal(ranked[0].score, 0);
  });

  it("falls back to active-recall when no rules match", () => {
    const ranked = scoreAndRankMethods(
      {
        courseKind: "programming",
        assessment: "none",
        daysLeft: null,
        confidence: 5,
        lastQuizScore: 95,
        sessionMinutes: 60,
      },
      RULES,
      METHODS
    );

    assert.equal(ranked.length, 1);
    assert.equal(ranked[0].method.slug, "active-recall");
  });
});
