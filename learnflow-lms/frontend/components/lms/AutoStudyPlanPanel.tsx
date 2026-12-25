"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import GlowButton from "@/components/ui/GlowButton";
import { apiFetch } from "@/lib/api/client";
import type { StudyPlanState, StudyPlanSummary } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

interface GeneratePlanResponse extends StudyPlanSummary {
  plan: StudyPlanState["plan"];
}

export default function AutoStudyPlanPanel({
  initialState,
  defaultDailyCap = 120,
}: {
  initialState: StudyPlanState | null;
  defaultDailyCap?: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<StudyPlanState | null>(initialState);
  const [horizonDays, setHorizonDays] = useState(
    String(initialState?.plan?.horizon_days ?? 14)
  );
  const [dailyCapMin, setDailyCapMin] = useState(
    String(initialState?.plan?.daily_cap_min ?? defaultDailyCap)
  );
  const [blockMinutes, setBlockMinutes] = useState("45");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<StudyPlanSummary | null>(
    initialState?.plan?.summary ?? null
  );

  async function handleGenerate() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<GeneratePlanResponse>("/me/study-plan/generate", {
        method: "POST",
        body: JSON.stringify({
          horizon_days: Number(horizonDays || 14),
          daily_cap_min: Number(dailyCapMin || defaultDailyCap),
          block_minutes: Number(blockMinutes || 45),
        }),
      });
      setLastResult(res);
      const refreshed = await apiFetch<StudyPlanState>("/me/study-plan").catch(() => null);
      if (refreshed) setState(refreshed);
      setNotice(
        `Scheduled ${res.sessions_created ?? 0} study block(s). Preserved ${res.preserved_sessions ?? 0} existing or edited session(s).`
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate study plan");
    } finally {
      setBusy(false);
    }
  }

  const unscheduled = lastResult?.unscheduled_items ?? [];
  const hasPlan = Boolean(state?.plan);

  return (
    <section className="card space-y-4 border-primary/30">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            Automatic Study Plan
          </p>
          <h2 className="font-serif text-xl font-bold text-main">
            {hasPlan ? "Adaptive Schedule Active" : "Build Your Study Schedule"}
          </h2>
          <p className="text-xs text-muted max-w-2xl">
            Places upcoming assignments, quizzes, tasks, and unfinished lessons into your weekly
            availability windows using recommended study methods. Regenerating never overwrites
            completed, manual, or edited sessions.
          </p>
        </div>

        <GlowButton variant="primary" size="sm" onClick={handleGenerate} disabled={busy}>
          {busy
            ? "Generating..."
            : hasPlan
              ? "Regenerate Plan"
              : "Generate Study Plan"}
        </GlowButton>
      </div>

      {/* Summary stats */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface-2/60 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Upcoming Auto Blocks
          </p>
          <p className="font-serif text-2xl font-bold text-primary mt-0.5">
            {state?.counts.auto_upcoming ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface-2/60 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Protected / Edited
          </p>
          <p className="font-serif text-2xl font-bold text-main mt-0.5">
            {state?.counts.protected_sessions ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface-2/60 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Last Updated
          </p>
          <p className="text-sm font-semibold text-main mt-1.5">
            {state?.plan?.generated_at ? formatDateTime(state.plan.generated_at) : "Not generated yet"}
          </p>
        </div>
      </div>

      {/* Controls */}
      <details className="rounded-xl border border-border/70 bg-surface-2/30 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-primary">
          Adjust planning window &amp; daily cap
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block text-xs font-medium text-muted">
            Horizon
            <select
              value={horizonDays}
              onChange={(e) => setHorizonDays(e.target.value)}
              className="input mt-1 text-sm"
            >
              <option value="7">Next 7 days</option>
              <option value="14">Next 14 days</option>
              <option value="21">Next 21 days</option>
              <option value="30">Next 30 days</option>
            </select>
          </label>
          <label className="block text-xs font-medium text-muted">
            Daily cap (minutes)
            <input
              type="number"
              min={30}
              max={720}
              step={15}
              value={dailyCapMin}
              onChange={(e) => setDailyCapMin(e.target.value)}
              className="input mt-1 text-sm"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            Session block length
            <select
              value={blockMinutes}
              onChange={(e) => setBlockMinutes(e.target.value)}
              className="input mt-1 text-sm"
            >
              <option value="30">30 minutes</option>
              <option value="45">45 minutes</option>
              <option value="60">60 minutes</option>
              <option value="90">90 minutes</option>
            </select>
          </label>
        </div>
      </details>

      {notice && (
        <div className="rounded-xl border border-success/30 bg-success-subtle/30 px-4 py-2.5 text-sm text-success">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      )}

      {unscheduled.length > 0 && (
        <div className="rounded-xl border border-warning/30 bg-warning-subtle/30 p-3 text-xs text-warning space-y-1">
          <p className="font-semibold">
            {lastResult?.unscheduled_count ?? unscheduled.length} item(s) could not fit in your
            current availability window:
          </p>
          <ul className="list-disc pl-4 space-y-0.5">
            {unscheduled.slice(0, 5).map((item, idx) => (
              <li key={idx}>
                <span className="font-medium">{item.title}</span> &mdash; {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
