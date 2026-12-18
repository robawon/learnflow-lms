import Link from "next/link";
import { notFound } from "next/navigation";
import CourseAnnouncementsPanel from "@/components/lms/CourseAnnouncementsPanel";
import CourseFields from "@/components/lms/CourseFields";
import EnrollmentPanel, { type EnrollmentRow } from "@/components/lms/EnrollmentPanel";
import Flash from "@/components/ui/Flash";
import StatusBadge from "@/components/ui/StatusBadge";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { Announcement, CourseDetail } from "@/lib/types";
import {
  addLesson,
  addModule,
  deleteCourse,
  deleteLesson,
  deleteMaterial,
  deleteModule,
  setCourseStatus,
  updateCourse,
  updateLesson,
  updateModule,
  uploadMaterial,
} from "@/modules/lms/actions/courses";

// Course editor page: manages details, modules/lessons (create, inline edit, delete), materials, announcements, and enrollments.
export default async function CourseEditor({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { msg?: string; error?: string };
}) {
  const token = await getServerAccessToken();

  let course: CourseDetail;
  try {
    course = await serverApiFetch<CourseDetail>(`/courses/${params.id}`, { token });
  } catch {
    notFound();
  }

  const [enrollmentsRes, announcementsRes] = await Promise.all([
    serverApiFetchPaginated<EnrollmentRow>(`/courses/${params.id}/enrollments?page=1&pageSize=100`, {
      token,
    }).catch(() => ({ data: [] as EnrollmentRow[] })),
    serverApiFetchPaginated<Announcement>(`/courses/${params.id}/announcements?page=1&pageSize=20`, {
      token,
    }).catch(() => ({ data: [] as Announcement[] })),
  ]);

  const modules = [...(course.course_modules ?? [])];
  const materials = course.materials ?? [];

  return (
    <div className="space-y-8">
      {/* Header: title, status and quick links */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-main">{course.title}</h1>
          <div className="mt-1">
            <StatusBadge status={course.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/instructor/courses/${course.id}/assignments`} className="btn-ghost">
            Assignments
          </Link>
          <Link href={`/instructor/courses/${course.id}/quizzes`} className="btn-ghost">
            Quizzes
          </Link>
          <Link href={`/instructor/courses/${course.id}/discussions`} className="btn-ghost">
            Discussions
          </Link>
          <Link href={`/instructor/courses/${course.id}/gradebook`} className="btn-ghost">
            Gradebook
          </Link>
          {(["draft", "published", "archived"] as const)
            .filter((s) => s !== course.status)
            .map((s) => (
              <form key={s} action={setCourseStatus}>
                <input type="hidden" name="id" value={course.id} />
                <input type="hidden" name="status" value={s} />
                <button className={s === "published" ? "btn" : "btn-ghost"}>
                  {s === "published" ? "Publish" : s === "draft" ? "Move to draft" : "Archive"}
                </button>
              </form>
            ))}
        </div>
      </div>

      <Flash msg={searchParams.msg} error={searchParams.error} />

      {/* Course details */}
      <form action={updateCourse} className="card space-y-4">
        <h2 className="font-semibold text-main">Course details</h2>
        <input type="hidden" name="id" value={course.id} />
        <CourseFields course={course} />
        <button className="btn">Save details</button>
      </form>

      {/* Modules and lessons */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-main">Modules and lessons</h2>
        {modules.map((m) => (
          <div key={m.id} className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-medium text-main">{m.title}</h3>
              <div className="flex items-center gap-2">
                <form action={deleteModule}>
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="course_id" value={course.id} />
                  <button className="btn-danger">Delete module</button>
                </form>
              </div>
            </div>

            <details className="rounded-lg border border-border/60 bg-surface-2/50 px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-primary">
                Rename module
              </summary>
              <form action={updateModule} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="course_id" value={course.id} />
                <input name="title" defaultValue={m.title} required className="input flex-1" />
                <button className="btn-ghost text-xs">Save title</button>
              </form>
            </details>

            <ul className="space-y-2 text-sm">
              {m.lessons.map((l) => (
                <li key={l.id} className="rounded-lg bg-surface-2 px-3 py-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-medium text-main">{l.title}</span>
                      {l.required === false && (
                        <span className="ml-2 text-xs text-muted">(Optional)</span>
                      )}
                    </div>
                    <form action={deleteLesson}>
                      <input type="hidden" name="id" value={l.id} />
                      <input type="hidden" name="course_id" value={course.id} />
                      <button className="btn-danger">Delete</button>
                    </form>
                  </div>

                  <details className="text-xs">
                    <summary className="cursor-pointer font-semibold text-primary">
                      Edit lesson
                    </summary>
                    <form action={updateLesson} className="mt-2 space-y-2 pt-1">
                      <input type="hidden" name="id" value={l.id} />
                      <input type="hidden" name="course_id" value={course.id} />
                      <input name="title" defaultValue={l.title} required className="input" />
                      <textarea
                        name="content"
                        rows={3}
                        defaultValue={l.content ?? ""}
                        placeholder="Lesson content"
                        className="input"
                      />
                      <label className="flex items-center gap-2 text-xs text-muted">
                        <input
                          type="checkbox"
                          name="required"
                          defaultChecked={l.required !== false}
                        />
                        Required for completion
                      </label>
                      <button className="btn-ghost text-xs">Save lesson</button>
                    </form>
                  </details>
                </li>
              ))}
              {m.lessons.length === 0 && <li className="text-muted">No lessons yet.</li>}
            </ul>

            <form action={addLesson} className="space-y-2 border-t border-border pt-3">
              <input type="hidden" name="module_id" value={m.id} />
              <input type="hidden" name="course_id" value={course.id} />
              <input name="title" placeholder="New lesson title" required className="input" />
              <textarea name="content" rows={2} placeholder="Lesson text (optional)" className="input" />
              <button className="btn-ghost">Add lesson</button>
            </form>
          </div>
        ))}
        <form action={addModule} className="card flex gap-2">
          <input type="hidden" name="course_id" value={course.id} />
          <input name="title" placeholder="New module title" required className="input" />
          <button className="btn whitespace-nowrap">Add module</button>
        </form>
      </section>

      {/* Learning materials */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-main">Learning materials</h2>
        <ul className="space-y-2 text-sm">
          {materials.map((m) => (
            <li key={m.id} className="card flex items-center justify-between py-3">
              {m.url ? (
                <a
                  href={m.url}
                  className="font-medium text-primary hover:underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {m.title}
                </a>
              ) : (
                <span>{m.title}</span>
              )}
              <form action={deleteMaterial}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="course_id" value={course.id} />
                <button className="btn-danger">Delete</button>
              </form>
            </li>
          ))}
          {materials.length === 0 && <li className="text-muted">No materials uploaded yet.</li>}
        </ul>
        <form action={uploadMaterial} className="card space-y-2">
          <input type="hidden" name="course_id" value={course.id} />
          <input name="title" placeholder="Title (optional)" className="input" />
          <select name="module_id" className="input" defaultValue="">
            <option value="">Not tied to a module</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <input name="file" type="file" required className="text-sm" />
          <button className="btn">Upload material</button>
        </form>
      </section>

      {/* Course Announcements */}
      <CourseAnnouncementsPanel courseId={course.id} announcements={announcementsRes.data} />

      {/* Enrolled students and enrollment requests */}
      <EnrollmentPanel courseId={course.id} rows={enrollmentsRes.data} />

      {/* Danger zone for draft/archived courses */}
      <section className="card flex flex-wrap items-center justify-between gap-4 border-danger/30 bg-danger-subtle/20">
        <div>
          <h2 className="font-semibold text-main">Delete course</h2>
          <p className="text-xs text-muted">
            {course.status === "published"
              ? "Move this course to draft or archived before deleting it."
              : "Permanently deletes this course and all its modules, lessons, and uploaded materials."}
          </p>
        </div>
        {course.status !== "published" && (
          <form action={deleteCourse}>
            <input type="hidden" name="id" value={course.id} />
            <button type="submit" className="btn-danger">
              Delete course
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
