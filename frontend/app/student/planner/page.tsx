import Link from "next/link";
import { redirect } from "next/navigation";
import Flash from "@/components/ui/Flash";
import PageHeader from "@/components/ui/PageHeader";
import GlowButton from "@/components/ui/GlowButton";
import GlowCard from "@/components/ui/GlowCard";
import StatusBadge from "@/components/ui/StatusBadge";
import {
  getServerAccessToken,
  serverApiFetch,
  serverApiFetchPaginated,
} from "@/lib/api/server";
import AutoStudyPlanPanel from "@/components/lms/AutoStudyPlanPanel";
import type {
  MyAssignmentItem,
  PersonalMaterial,
  PlannerPreferences,
  StudyAvailability,
  StudyPlanState,
  StudySessionWithRelations,
  StudyTask,
} from "@/lib/types";
import { formatDateTime, toLocalInputValue } from "@/lib/utils";
import {
  addStudyAvailability,
  createStudyTask,
  deletePersonalMaterial,
  deleteStudyAvailability,
  deleteStudyTask,
  rescheduleSession,
  savePlannerPreferences,
  toggleStudyTask,
} from "@/modules/planner/actions";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Returns a concise visual icon for a study method name.
function getMethodIcon(methodName?: string) {
  const name = methodName?.toLowerCase() || "";
  if (name.includes("pomodoro")) return "⏱";
  if (name.includes("feynman")) return "💡";
  if (name.includes("spaced") || name.includes("repetition")) return "🔁";
  if (name.includes("active") || name.includes("recall")) return "🧠";
  if (name.includes("sq3r")) return "📖";
  return "⚡";
}

// Study Planner overview powered by Express Study Planner endpoints.
export default async function PlannerHome({
  searchParams,
}: {
  searchParams: { msg?: string; error?: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const now = new Date();

  const [sessionsRes, assignmentsRes, tasksRes, prefs, availabilityRes, personalMaterialsRes, planState] =
    await Promise.all([
      serverApiFetchPaginated<StudySessionWithRelations>(
        "/me/study-sessions?page=1&pageSize=100",
        { token }
      ),
      serverApiFetchPaginated<MyAssignmentItem>(
        "/me/assignments?page=1&pageSize=20",
        { token }
      ),
      serverApiFetchPaginated<StudyTask>(
        "/me/study-tasks?page=1&pageSize=20",
        { token }
      ),
      serverApiFetch<PlannerPreferences>("/me/planner-preferences", { token }),
      serverApiFetchPaginated<StudyAvailability>(
        "/me/study-availability?page=1&pageSize=30",
        { token }
      ).catch(() => ({ data: [] as StudyAvailability[] })),
      serverApiFetchPaginated<PersonalMaterial>(
        "/me/personal-materials?page=1&pageSize=20",
        { token }
      ).catch(() => ({ data: [] as PersonalMaterial[] })),
      serverApiFetch<StudyPlanState>("/me/study-plan", { token }).catch(() => null),
    ]);

  const availability = availabilityRes.data;
  const personalMaterials = personalMaterialsRes.data;
  const sessions = sessionsRes.data;
  const endOf = (s: StudySessionWithRelations) =>
    new Date(s.planned_start).getTime() + s.planned_minutes * 60000;

  const planned = sessions.filter((s) => s.status === "planned");
  const upcoming = planned.filter((s) => endOf(s) >= now.getTime());
  const missed = planned.filter((s) => endOf(s) < now.getTime());
  const finished = sessions
    .filter((s) => s.status === "completed" || s.status === "partial")
    .reverse()
    .slice(0, 5);

  const deadlines = assignmentsRes.data.filter(
    (d) => !d.my_submission && new Date(d.due_at) >= now
  );
  const tasks = tasksRes.data;
  const tomorrow = new Date(now.getTime() + 86400000);

  // Generate 7-day weekly strip
  const daysOfWeek = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date();
    d.setDate(now.getDate() + i);
    const dayName = d.toLocaleDateString("en-US", { weekday: "short" });
    const dayNum = d.getDate();
    const isToday = i === 0;
    return { date: d, dayName, dayNum, isToday };
  });

  return (
    <div className="space-y-8 animate-fade-in-up">
      <PageHeader
        title="Study Planner"
        subtitle="Intelligent scheduling, spaced repetition, and missed session recovery."
        action={
          <div className="flex items-center gap-3">
            <Link href="/student/planner/methods" className="btn-ghost">
              Study Methods
            </Link>
            <Link href="/student/planner/new">
              <GlowButton variant="accent" size="sm">
                + Plan a session
              </GlowButton>
            </Link>
          </div>
        }
      />

      <Flash msg={searchParams.msg} error={searchParams.error} />

      {/* Weekly Day Strip */}
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            This Week&apos;s Focus Rhythm
          </p>
          <p className="text-xs text-muted">
            Weekly target:{" "}
            <span className="font-semibold text-main">
              {prefs.weekly_goal_min ?? 600} min
            </span>{" "}
            &middot; Daily target:{" "}
            <span className="font-semibold text-main">
              {prefs.daily_goal_min ?? 120} min
            </span>
          </p>
        </div>
        <div className="grid grid-cols-7 gap-2">
          {daysOfWeek.map((day, idx) => (
            <div
              key={idx}
              className={`rounded-xl border p-2.5 sm:p-3 text-center transition ${
                day.isToday
                  ? "border-primary bg-primary-subtle text-primary shadow-sm"
                  : "border-border bg-surface-2 text-muted"
              }`}
            >
              <p className="text-[11px] font-bold uppercase">{day.dayName}</p>
              <p className="font-serif text-lg font-bold text-main mt-0.5">{day.dayNum}</p>
              <div className="mt-1 flex justify-center">
                <span className={`h-1.5 w-1.5 rounded-full ${day.isToday ? "bg-primary" : "bg-border"}`} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Automatic Study Plan Generator */}
      <AutoStudyPlanPanel
        initialState={planState}
        defaultDailyCap={prefs.daily_goal_min ?? 120}
      />

      {/* Missed Sessions Recovery Card */}
      {missed.length > 0 && (
        <section className="rounded-2xl border border-danger/40 bg-danger-subtle/30 p-6 shadow-sm space-y-4 animate-pulse-glow">
          <div className="flex items-center gap-3">
            <span className="flex h-3 w-3 rounded-full bg-danger animate-ping" />
            <h2 className="font-serif text-xl font-bold text-danger">
              Missed Sessions ({missed.length}) &mdash; Recovery Needed
            </h2>
          </div>
          <p className="text-sm text-muted">
            These planned sessions elapsed without being logged. Reschedule with one click to keep your study momentum unbroken.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            {missed.map((s) => (
              <div key={s.id} className="card space-y-3 border-danger/30">
                <div>
                  <h3 className="font-semibold text-main">{s.title}</h3>
                  <p className="text-xs text-muted mt-0.5">
                    Was scheduled for {formatDateTime(s.planned_start)} &middot; {s.planned_minutes} min
                  </p>
                </div>
                <form action={rescheduleSession} className="space-y-2">
                  <input type="hidden" name="id" value={s.id} />
                  <label className="block text-xs font-medium text-muted">
                    Reschedule to:
                    <input
                      name="planned_start"
                      type="datetime-local"
                      defaultValue={toLocalInputValue(tomorrow)}
                      required
                      className="input mt-1"
                    />
                  </label>
                  <GlowButton variant="traffic" size="sm" className="w-full">
                    Reschedule Session
                  </GlowButton>
                </form>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Upcoming Sessions Grid */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-bold text-main">
          Upcoming Scheduled Sessions
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {upcoming.map((s) => {
            const methodIcon = getMethodIcon(s.study_methods?.name);
            return (
              <Link key={s.id} href={`/student/planner/sessions/${s.id}`} className="block group">
                <GlowCard className="h-full border-border hover:border-primary/45 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-xs text-muted mb-2">
                      <span className="flex items-center gap-1.5 font-semibold text-primary">
                        <span>{methodIcon}</span>
                        <span>{s.study_methods?.name ?? "Independent Study"}</span>
                      </span>
                      <StatusBadge status={s.status} size="sm" />
                    </div>

                    <h3 className="font-serif text-lg font-bold text-main group-hover:text-primary transition line-clamp-2">
                      {s.title}
                    </h3>

                    {s.courses?.title && (
                      <p className="text-xs text-muted mt-1">{s.courses.title}</p>
                    )}

                    {(s.auto_generated || s.student_edited) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {s.student_edited ? (
                          <span className="rounded-full border border-success/30 bg-success-subtle/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-success">
                            Edited &middot; Protected
                          </span>
                        ) : (
                          <span className="rounded-full border border-primary/30 bg-primary-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
                            Auto-planned
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 pt-3 border-t border-border flex items-center justify-between text-xs text-muted">
                    <span>⏱ {s.planned_minutes} mins</span>
                    <span className="font-semibold text-primary">Start Room &rarr;</span>
                  </div>
                </GlowCard>
              </Link>
            );
          })}

          {upcoming.length === 0 && (
            <div className="col-span-full card text-center py-10">
              <p className="text-muted">No sessions currently scheduled on your planner.</p>
              <Link href="/student/planner/new" className="inline-block mt-3">
                <GlowButton variant="accent" size="sm">
                  Plan a new study session
                </GlowButton>
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Study Tasks Checklist & Study Goals */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <section className="lg:col-span-7 card space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold text-main">Study Tasks</h2>
            <span className="text-xs text-muted">
              {tasks.filter((t) => t.status === "pending").length} open
            </span>
          </div>

          <form action={createStudyTask} className="grid gap-2 sm:grid-cols-12">
            <input
              name="title"
              required
              placeholder="Add a revision task (e.g. Summarize Week 4 lecture)..."
              className="input sm:col-span-6 text-sm"
            />
            <select name="priority" defaultValue="medium" className="input sm:col-span-3 text-sm">
              <option value="low">Low priority</option>
              <option value="medium">Medium</option>
              <option value="high">High priority</option>
            </select>
            <button type="submit" className="btn sm:col-span-3 text-sm">
              Add task
            </button>
          </form>

          <ul className="space-y-2">
            {tasks.map((task) => (
              <li
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm"
              >
                <div className="flex items-center gap-3">
                  <form action={toggleStudyTask}>
                    <input type="hidden" name="id" value={task.id} />
                    <input type="hidden" name="status" value={task.status} />
                    <button
                      type="submit"
                      className={`flex h-5 w-5 items-center justify-center rounded border text-xs font-bold ${
                        task.status === "completed"
                          ? "border-success bg-success text-white"
                          : "border-border bg-surface text-transparent hover:border-primary"
                      }`}
                      title="Toggle completion"
                    >
                      ✓
                    </button>
                  </form>
                  <div>
                    <p
                      className={`font-medium ${
                        task.status === "completed" ? "line-through text-muted" : "text-main"
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-[11px] text-muted">
                      Priority: {task.priority}
                      {task.due_at ? ` · Due ${formatDateTime(task.due_at)}` : ""}
                    </p>
                  </div>
                </div>
                <form action={deleteStudyTask}>
                  <input type="hidden" name="id" value={task.id} />
                  <button type="submit" className="text-xs text-danger hover:underline">
                    Delete
                  </button>
                </form>
              </li>
            ))}
            {tasks.length === 0 && (
              <li className="text-xs text-muted py-2">No study tasks added yet.</li>
            )}
          </ul>
        </section>

        <section className="lg:col-span-5 card space-y-4">
          <h2 className="font-serif text-xl font-bold text-main">Study Goals</h2>
          <p className="text-xs text-muted">
            Your weekly goal syncs directly with your Student Dashboard progress bar.
          </p>
          <form action={savePlannerPreferences} className="space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Weekly Study Goal (minutes)
              <input
                name="weekly_goal_min"
                type="number"
                min={10}
                max={10080}
                defaultValue={prefs.weekly_goal_min ?? 600}
                className="input mt-1 text-sm"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                Daily Goal (min)
                <input
                  name="daily_goal_min"
                  type="number"
                  min={10}
                  max={1440}
                  defaultValue={prefs.daily_goal_min ?? 120}
                  className="input mt-1 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                Reminder Lead (min)
                <input
                  name="remind_minutes"
                  type="number"
                  min={0}
                  max={1440}
                  defaultValue={prefs.remind_minutes ?? 15}
                  className="input mt-1 text-sm"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs text-main">
              <input
                name="prefers_group"
                type="checkbox"
                defaultChecked={Boolean(prefs.prefers_group)}
                className="accent-primary"
              />
              Prefer collaborative study group sessions
            </label>
            <button type="submit" className="btn-ghost text-sm w-full">
              Save goals
            </button>
          </form>
        </section>
      </div>

      {/* Deadlines to Plan Section */}
      {deadlines.length > 0 && (
        <section className="card space-y-4 border-accent/20">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold text-main">
              Assignments to Plan For
            </h2>
            <Link href="/student/assignments" className="text-xs font-semibold text-accent hover:underline">
              View all
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {deadlines.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-xl border border-border bg-surface-2 p-3.5"
              >
                <div>
                  <h3 className="font-semibold text-sm text-main">{d.title}</h3>
                  <p className="text-xs text-muted mt-0.5">
                    {d.courses?.title} &middot; Due {formatDateTime(d.due_at)}
                  </p>
                </div>
                <Link href={`/student/planner/new?assignment=${d.id}`}>
                  <GlowButton variant="accent" size="sm">
                    Plan
                  </GlowButton>
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Weekly Study Availability & Personal Notes Library */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <section className="lg:col-span-6 card space-y-4">
          <h2 className="font-serif text-xl font-bold text-main">Weekly Study Availability</h2>
          <p className="text-xs text-muted">
            Save recurring weekly time blocks when you are free for focused study sessions.
          </p>

          <form action={addStudyAvailability} className="grid gap-2 sm:grid-cols-12">
            <select name="weekday" defaultValue="1" className="input sm:col-span-4 text-sm">
              {WEEKDAYS.map((day, idx) => (
                <option key={day} value={idx}>
                  {day}
                </option>
              ))}
            </select>
            <input name="start_time" type="time" defaultValue="18:00" required className="input sm:col-span-3 text-sm" />
            <input name="end_time" type="time" defaultValue="20:00" required className="input sm:col-span-3 text-sm" />
            <button type="submit" className="btn-ghost sm:col-span-2 text-xs">
              Add
            </button>
          </form>

          <ul className="space-y-2 text-sm">
            {availability.map((slot) => (
              <li
                key={slot.id}
                className="flex items-center justify-between rounded-xl border border-border bg-surface-2 px-3 py-2"
              >
                <span className="font-medium text-main">
                  {WEEKDAYS[slot.weekday] ?? `Day ${slot.weekday}`} &middot;{" "}
                  <span className="text-muted">
                    {slot.start_time.slice(0, 5)} &ndash; {slot.end_time.slice(0, 5)}
                  </span>
                </span>
                <form action={deleteStudyAvailability}>
                  <input type="hidden" name="id" value={slot.id} />
                  <button type="submit" className="text-xs text-danger hover:underline">
                    Remove
                  </button>
                </form>
              </li>
            ))}
            {availability.length === 0 && (
              <li className="text-xs text-muted py-2">No study availability windows added yet.</li>
            )}
          </ul>
        </section>

        <section className="lg:col-span-6 card space-y-4">
          <h2 className="font-serif text-xl font-bold text-main">Personal Notes Library</h2>
          <p className="text-xs text-muted">
            Private notes and files you uploaded inside study sessions.
          </p>

          <ul className="space-y-2 text-sm">
            {personalMaterials.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="font-medium text-main truncate">{m.title}</p>
                  <p className="text-[11px] text-muted">Uploaded {formatDateTime(m.created_at)}</p>
                </div>
                <div className="flex items-center gap-3">
                  {m.url && (
                    <a
                      href={m.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Open ↗
                    </a>
                  )}
                  <form action={deletePersonalMaterial}>
                    <input type="hidden" name="id" value={m.id} />
                    <button type="submit" className="text-xs text-danger hover:underline">
                      Delete
                    </button>
                  </form>
                </div>
              </li>
            ))}
            {personalMaterials.length === 0 && (
              <li className="text-xs text-muted py-2">
                No personal study files uploaded yet. Upload notes inside any study session room.
              </li>
            )}
          </ul>
        </section>
      </div>

      {/* Finished Sessions Archive */}
      {finished.length > 0 && (
        <section className="card space-y-3">
          <h2 className="font-serif text-lg font-bold text-main">
            Recently Finished Focus Blocks
          </h2>
          <div className="space-y-2">
            {finished.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-xl border border-border/60 bg-surface-2/60 p-3 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="text-success font-bold">✓</span>
                  <span className="font-semibold text-main">{s.title}</span>
                </div>
                <div className="flex items-center gap-3 text-muted">
                  <span>{s.actual_minutes ?? s.planned_minutes} min logged</span>
                  <StatusBadge status={s.status} size="sm" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
