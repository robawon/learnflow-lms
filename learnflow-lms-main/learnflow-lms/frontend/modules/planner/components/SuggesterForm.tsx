"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api/client";
import type { AssessmentKind, CourseKind, MethodSuggestion } from "@/lib/types";

// Interactive form for the study method finder backed by Express POST /api/v1/suggest.
export default function SuggesterForm() {
  const [courseKind, setCourseKind] = useState<CourseKind>("theory");
  const [assessment, setAssessment] = useState<AssessmentKind>("quiz");
  const [daysLeft, setDaysLeft] = useState(5);
  const [confidence, setConfidence] = useState(3);
  const [lastQuizScore, setLastQuizScore] = useState<string>("");
  const [sessionMinutes, setSessionMinutes] = useState(60);
  const [results, setResults] = useState<MethodSuggestion[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Sends the student's situation to POST /api/v1/suggest and stores ranked method recommendations.
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const suggestions = await apiFetch<MethodSuggestion[]>("/suggest", {
        method: "POST",
        body: JSON.stringify({
          courseKind,
          assessment,
          daysLeft: assessment === "none" ? null : daysLeft,
          confidence,
          lastQuizScore: lastQuizScore === "" ? null : Number(lastQuizScore),
          sessionMinutes,
        }),
      });
      setResults(suggestions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load suggestions");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {/* Left column: situation input form */}
      <form onSubmit={submit} className="card space-y-3">
        <label className="block text-sm font-medium text-main">
          Course type
          <select
            className="input mt-1"
            value={courseKind}
            onChange={(e) => setCourseKind(e.target.value as CourseKind)}
          >
            <option value="theory">Theory</option>
            <option value="problem_solving">Problem solving</option>
            <option value="programming">Programming</option>
            <option value="writing">Writing / project</option>
          </select>
        </label>

        <label className="block text-sm font-medium text-main">
          Upcoming assessment
          <select
            className="input mt-1"
            value={assessment}
            onChange={(e) => setAssessment(e.target.value as AssessmentKind)}
          >
            <option value="none">None</option>
            <option value="quiz">Quiz</option>
            <option value="assignment">Assignment</option>
            <option value="midterm">Midterm</option>
            <option value="final">Final exam</option>
          </select>
        </label>

        {assessment !== "none" && (
          <label className="block text-sm font-medium text-main">
            Days left
            <input
              type="number"
              min={0}
              className="input mt-1"
              value={daysLeft}
              onChange={(e) => setDaysLeft(Number(e.target.value))}
            />
          </label>
        )}

        <label className="block text-sm font-medium text-main">
          Confidence in the topic (1-5): <span className="font-bold text-primary">{confidence}</span>
          <input
            type="range"
            min={1}
            max={5}
            className="mt-1 w-full accent-primary"
            value={confidence}
            onChange={(e) => setConfidence(Number(e.target.value))}
          />
        </label>

        <label className="block text-sm font-medium text-main">
          Last quiz score % (optional)
          <input
            type="number"
            min={0}
            max={100}
            className="input mt-1"
            value={lastQuizScore}
            onChange={(e) => setLastQuizScore(e.target.value)}
          />
        </label>

        <label className="block text-sm font-medium text-main">
          Session length (minutes)
          <input
            type="number"
            min={10}
            step={5}
            className="input mt-1"
            value={sessionMinutes}
            onChange={(e) => setSessionMinutes(Number(e.target.value))}
          />
        </label>

        <button className="btn" disabled={loading}>
          {loading ? "Analyzing..." : "Suggest a method"}
        </button>
        {error && <p className="text-sm text-danger">{error}</p>}
      </form>

      {/* Right column: ranked recommendations */}
      <div className="space-y-3">
        {results?.map((s, idx) => (
          <div key={s.method.id} className="card space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              {idx === 0 ? "Best match" : `Option ${idx + 1}`}
            </p>
            <h3 className="font-serif text-lg font-bold text-main">{s.method.name}</h3>
            <p className="text-sm text-muted">{s.method.description}</p>
            <details className="pt-1 text-sm">
              <summary className="cursor-pointer font-medium text-primary">Why this method?</summary>
              <ul className="mt-1 list-disc pl-5 text-muted">
                {s.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </details>
            <ol className="list-decimal pl-5 text-sm text-main space-y-1">
              {s.method.steps.map((st, i) => (
                <li key={i}>{st}</li>
              ))}
            </ol>
          </div>
        ))}
        {!results && (
          <p className="text-sm text-muted">
            Describe your upcoming study block and click &ldquo;Suggest a method&rdquo; for tailored recommendations.
          </p>
        )}
      </div>
    </div>
  );
}
