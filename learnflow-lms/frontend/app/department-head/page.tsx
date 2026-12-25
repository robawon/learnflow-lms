import Link from "next/link";
import { redirect } from "next/navigation";
import StudyAdherenceCard from "@/components/lms/StudyAdherenceCard";
import GlowCard from "@/components/ui/GlowCard";
import PageHeader from "@/components/ui/PageHeader";
import {
  getOrEnsureServerProfile,
  getServerAccessToken,
  serverApiFetch,
  serverApiFetchPaginated,
} from "@/lib/api/server";
import type { Department, StudyAdherenceSummary } from "@/lib/types";

interface DeptSummary {
  department_id: string | null;
  courses_total: number;
  courses_published: number;
  instructors_total: number;
  students_total: number;
  active_enrollments: number;
  avg_lesson_pct: number;
  pending_requests: number;
}

// Department Head portal overview with live department KPIs and quick links.
export default async function DepartmentHeadHome() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const profileResult = await getOrEnsureServerProfile(token);
  const profile = profileResult.profile;
  if (!profile) redirect("/login");

  const [departmentsRes, summaryRes, adherenceRes] = await Promise.all([
    serverApiFetchPaginated<Department>("/departments?page=1&pageSize=100", { token }).catch(() => ({
      data: [] as Department[],
    })),
    serverApiFetch<DeptSummary>("/dashboard/department-head", { token }).catch(() => null),
    serverApiFetch<StudyAdherenceSummary>("/departments/study-adherence", { token }).catch(() => null),
  ]);

  const myDept = departmentsRes.data.find((d) => d.id === profile.department_id);
  const stats = summaryRes ?? {
    department_id: profile.department_id ?? null,
    courses_total: 0,
    courses_published: 0,
    instructors_total: 0,
    students_total: 0,
    active_enrollments: 0,
    avg_lesson_pct: 0,
    pending_requests: 0,
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Department Head Portal"
        subtitle={
          myDept
            ? `${myDept.name} (${myDept.code}) — courses, assignments, and progress overview`
            : "Institutional department workspace"
        }
        action={
          <Link href="/department-head/courses" className="btn text-sm">
            Manage Courses &amp; Assignments &rarr;
          </Link>
        }
      />

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <GlowCard glowColor="blue">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Courses</p>
          <p className="mt-2 font-serif text-3xl font-bold text-main">{stats.courses_total}</p>
          <p className="mt-1 text-xs text-muted">{stats.courses_published} published</p>
        </GlowCard>

        <GlowCard glowColor="brown">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Instructors</p>
          <p className="mt-2 font-serif text-3xl font-bold text-main">{stats.instructors_total}</p>
          <p className="mt-1 text-xs text-muted">Active faculty in department</p>
        </GlowCard>

        <GlowCard glowColor="blue">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Students</p>
          <p className="mt-2 font-serif text-3xl font-bold text-main">{stats.students_total}</p>
          <p className="mt-1 text-xs text-muted">{stats.active_enrollments} active enrollments</p>
        </GlowCard>

        <GlowCard glowColor="brown">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Avg Completion</p>
          <p className="mt-2 font-serif text-3xl font-bold text-main">{stats.avg_lesson_pct}%</p>
          <p className="mt-1 text-xs text-muted">Across enrolled department courses</p>
        </GlowCard>

        <GlowCard glowColor="blue">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Account Requests</p>
          <p className="mt-2 font-serif text-3xl font-bold text-main">{stats.pending_requests}</p>
          <p className="mt-1 text-xs text-muted">Pending admin review</p>
        </GlowCard>

        <GlowCard glowColor="brown">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Your ID Code</p>
          <p className="mt-2 font-mono text-2xl font-bold text-primary">
            {profile.user_code ?? "Pending"}
          </p>
          <p className="mt-1 text-xs text-muted">
            {myDept ? `${myDept.name} (${myDept.code})` : "Unassigned department"}
          </p>
        </GlowCard>
      </div>

      <StudyAdherenceCard
        adherence={adherenceRes}
        heading="Department Study Plan Adherence"
      />

      <div className="grid gap-5 md:grid-cols-2">
        <Link href="/department-head/courses" className="card hover:border-primary/40 transition space-y-2">
          <h2 className="font-serif text-xl font-bold text-main">Courses &amp; Assignments &rarr;</h2>
          <p className="text-sm text-muted">
            Create department courses, assign owner and co-instructors, enroll students individually, by CSV, by year, or by section, and monitor read-only student progress.
          </p>
        </Link>
        <Link href="/department-head/account-requests" className="card hover:border-primary/40 transition space-y-2">
          <h2 className="font-serif text-xl font-bold text-main">Account Requests &rarr;</h2>
          <p className="text-sm text-muted">
            Request new student or instructor accounts for your department individually or via CSV upload.
          </p>
        </Link>
      </div>
    </div>
  );
}
