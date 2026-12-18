import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ClaimCertificateButton from "@/components/lms/ClaimCertificateButton";
import StudentCourseViewer from "@/components/lms/StudentCourseViewer";
import StatusBadge from "@/components/ui/StatusBadge";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { Announcement, CourseDetail, CourseQuizItem } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { withdrawFromCourse } from "@/modules/lms/actions/enrollment";

// Student course view: loads course lessons, quizzes, announcements, Q&A link, and certificate claim card from Express.
export default async function StudentCourse({ params }: { params: { id: string } }) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let course: CourseDetail;
  try {
    course = await serverApiFetch<CourseDetail>(`/courses/${params.id}`, { token });
  } catch {
    notFound();
  }

  if (!course.viewer_enrollment || course.viewer_enrollment.status === "pending") {
    redirect(`/courses/${params.id}`);
  }

  const [announcementsRes, quizzesRes] = await Promise.all([
    serverApiFetchPaginated<Announcement>(`/courses/${params.id}/announcements?page=1&pageSize=20`, {
      token,
    }).catch(() => ({ data: [] as Announcement[] })),
    serverApiFetchPaginated<CourseQuizItem>(`/courses/${params.id}/quizzes?page=1&pageSize=30`, {
      token,
    }).catch(() => ({ data: [] as CourseQuizItem[] })),
  ]);

  const lessonIds = course.course_modules.flatMap((m) => m.lessons.map((l) => l.id));
  const doneIds = course.completed_lesson_ids ?? [];
  const materials = course.materials.map((m) => ({ ...m, url: m.url ?? null }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link href={`/student/courses/${course.id}/discussions`} className="btn-ghost text-sm">
          Course Discussions &amp; Q&amp;A &rarr;
        </Link>
      </div>

      <StudentCourseViewer
        course={course}
        modules={course.course_modules}
        materials={materials}
        initialDoneIds={doneIds}
        totalLessons={lessonIds.length}
      />

      {/* Course Quizzes */}
      <section className="card space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl font-bold text-main">Quizzes</h2>
          <span className="text-xs text-muted">{quizzesRes.data.length} available</span>
        </div>

        <div className="space-y-3">
          {quizzesRes.data.map((q) => (
            <div
              key={q.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 p-4"
            >
              <div>
                <h3 className="font-semibold text-main">{q.title}</h3>
                <p className="text-xs text-muted mt-0.5">
                  {q.question_count} question(s) &middot; Pass {q.pass_score ?? 50}% &middot;{" "}
                  {q.attempts_used} / {q.max_attempts ?? 1} attempt(s) used
                  {q.best_score !== null ? ` · Best: ${q.best_score}%` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {q.passed && <StatusBadge status="graded" size="sm" />}
                <Link href={`/student/courses/${course.id}/quizzes/${q.id}`} className="btn text-xs">
                  {q.in_progress_attempt_id
                    ? "Resume Quiz"
                    : q.attempts_used > 0
                    ? "View / Retake"
                    : "Take Quiz"}
                </Link>
              </div>
            </div>
          ))}
          {quizzesRes.data.length === 0 && (
            <p className="text-sm text-muted">No quizzes published in this course yet.</p>
          )}
        </div>
      </section>

      {/* Course Certificate Card */}
      <section className="card flex flex-wrap items-center justify-between gap-4 border-accent/30 bg-gradient-to-r from-accent-subtle/30 via-surface to-surface-2">
        <div className="space-y-1">
          <h2 className="font-serif text-lg font-bold text-main">Course Certificate</h2>
          <p className="text-xs text-muted">
            Complete all required lessons and pass all course quizzes to earn a verified completion certificate.
          </p>
        </div>
        <ClaimCertificateButton courseId={course.id} />
      </section>

      {/* Course Announcements */}
      <section className="card space-y-4">
        <h2 className="font-serif text-xl font-bold text-main">Course Announcements</h2>
        <div className="space-y-3">
          {announcementsRes.data.map((a) => (
            <article key={a.id} className="rounded-xl border border-border bg-surface-2/60 p-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-main">{a.title}</h3>
                <span className="text-xs text-muted">{formatDateTime(a.created_at)}</span>
              </div>
              {a.body && <p className="text-sm text-muted whitespace-pre-wrap">{a.body}</p>}
              {a.profiles?.full_name && (
                <p className="text-[11px] font-medium text-muted">Posted by {a.profiles.full_name}</p>
              )}
            </article>
          ))}
          {announcementsRes.data.length === 0 && (
            <p className="text-sm text-muted">No announcements posted for this course yet.</p>
          )}
        </div>
      </section>

      {/* Course Enrollment Management */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-2/50 p-4">
        <div>
          <p className="text-sm font-medium text-main">Leave this course?</p>
          <p className="text-xs text-muted">
            Withdrawing removes your active enrollment. You can re-enroll later if open.
          </p>
        </div>
        <form action={withdrawFromCourse}>
          <input type="hidden" name="course_id" value={course.id} />
          <button
            type="submit"
            className="rounded-xl border border-danger/30 px-4 py-2 text-xs font-semibold text-danger hover:bg-danger-subtle transition"
          >
            Withdraw from course
          </button>
        </form>
      </section>
    </div>
  );
}
