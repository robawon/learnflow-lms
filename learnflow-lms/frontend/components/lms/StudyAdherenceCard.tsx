import type { StudyAdherenceSummary } from "@/lib/types";

// Privacy-safe aggregated study plan adherence card for instructors, department heads, and admins.
// Never displays individual student schedules, session titles, or personal study notes.
export default function StudyAdherenceCard({
  adherence,
  heading = "Study Plan Adherence (Aggregated)",
}: {
  adherence: StudyAdherenceSummary | null;
  heading?: string;
}) {
  if (!adherence) return null;

  const planAdoptionPct =
    adherence.enrolled_students > 0
      ? Math.round((adherence.students_with_active_plan / adherence.enrolled_students) * 100)
      : 0;

  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
            Cohort Engagement &middot; Privacy-Safe
          </p>
          <h2 className="font-serif text-lg font-bold text-main mt-0.5">{heading}</h2>
          <p className="text-xs text-muted">
            Aggregate metrics only — individual student plans, notes, and schedules remain private.
          </p>
        </div>
      </div>

      {adherence.privacy_suppressed ? (
        <div className="rounded-xl border border-border bg-surface-2/50 px-4 py-3 text-xs text-muted">
          Aggregate study-plan metrics are shown once at least 3 active students are enrolled
          (currently {adherence.enrolled_students}) to protect individual privacy.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-surface-2/60 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Active Study Plans
            </p>
            <p className="font-serif text-2xl font-bold text-main mt-1">
              {planAdoptionPct}%
            </p>
            <p className="text-[11px] text-muted">
              {adherence.students_with_active_plan} / {adherence.enrolled_students} students
            </p>
          </div>

          <div className="rounded-xl border border-border bg-surface-2/60 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              30-Day Adherence
            </p>
            <p className="font-serif text-2xl font-bold text-primary mt-1">
              {adherence.adherence_percent !== null ? `${adherence.adherence_percent}%` : "N/A"}
            </p>
            <p className="text-[11px] text-muted">
              {adherence.completed_sessions_30d} completed &middot; {adherence.missed_sessions_30d} missed
            </p>
          </div>

          <div className="rounded-xl border border-border bg-surface-2/60 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Active This Week
            </p>
            <p className="font-serif text-2xl font-bold text-success mt-1">
              {adherence.students_with_sessions_7d}
            </p>
            <p className="text-[11px] text-muted">students with planned/logged blocks</p>
          </div>

          <div className="rounded-xl border border-border bg-surface-2/60 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Avg Study / Student (7d)
            </p>
            <p className="font-serif text-2xl font-bold text-main mt-1">
              {adherence.avg_actual_minutes_per_student_7d} min
            </p>
            <p className="text-[11px] text-muted">completed focus time</p>
          </div>
        </div>
      )}
    </section>
  );
}
