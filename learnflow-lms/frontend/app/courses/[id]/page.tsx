import Link from "next/link";
import { notFound } from "next/navigation";
import Flash from "@/components/ui/Flash";
import PublicNav from "@/components/ui/PublicNav";
import GlowButton from "@/components/ui/GlowButton";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { CourseDetail, Profile } from "@/lib/types";
import { enrollInCourse } from "@/modules/lms/actions/enrollment";

// Course Details: banner header, syllabus overview, and enrollment sidebar powered by Express API.
export default async function CourseDetails({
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

  if (!course || course.status !== "published") notFound();

  let role: string | null = null;
  if (token) {
    try {
      const profile = await serverApiFetch<Profile>("/me", { token });
      role = profile.role;
    } catch {
      role = null;
    }
  }

  const enrollmentStatus = course.viewer_enrollment?.status ?? null;
  const moduleCount = course.course_modules?.length ?? 0;
  const lessonCount = (course.course_modules ?? []).reduce(
    (acc, m) => acc + (m.lessons?.length ?? 0),
    0
  );

  return (
    <div className="min-h-screen bg-bg text-main selection:bg-primary/20">
      <PublicNav />

      {/* Course Banner */}
      <div className="border-b border-border bg-surface-2/70 py-10">
        <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16">
          <Link
            href="/courses"
            className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-main mb-4"
          >
            &larr; Back to all courses
          </Link>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <span className="rounded-full bg-primary-subtle px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">
              {course.category ?? "General"}
            </span>
            <span className="text-xs text-muted">
              {moduleCount} modules &middot; {lessonCount} lessons
            </span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-main">
            {course.title}
          </h1>
        </div>
      </div>

      <main className="w-full px-4 py-10 sm:px-8 lg:px-12 xl:px-16">
        <Flash msg={searchParams.msg} error={searchParams.error} />

        <div className="grid gap-10 lg:grid-cols-12 mt-6">
          {/* Main Course Content */}
          <div className="lg:col-span-8 space-y-8">
            <section className="card space-y-4">
              <h2 className="font-serif text-2xl font-bold text-main">About this course</h2>
              <p className="text-muted leading-relaxed whitespace-pre-line text-base">
                {course.description}
              </p>
            </section>

            {course.objectives && (
              <section className="card space-y-3 border-accent/20">
                <div className="flex items-center gap-2 text-accent">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <h2 className="font-serif text-xl font-bold text-main">What you will learn</h2>
                </div>
                <p className="text-sm text-muted leading-relaxed whitespace-pre-line">
                  {course.objectives}
                </p>
              </section>
            )}

            {course.prerequisites && (
              <section className="card space-y-3">
                <div className="flex items-center gap-2 text-warning">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <h2 className="font-serif text-xl font-bold text-main">Prerequisites</h2>
                </div>
                <p className="text-sm text-muted leading-relaxed whitespace-pre-line">
                  {course.prerequisites}
                </p>
              </section>
            )}

            {/* Course Syllabus Outline */}
            <section className="card space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl font-bold text-main">Course Curriculum</h2>
                <span className="text-xs text-muted">
                  {moduleCount} modules &middot; {lessonCount} lessons
                </span>
              </div>

              <div className="space-y-3">
                {(course.course_modules ?? []).map((mod, idx) => (
                  <div key={mod.id} className="rounded-xl border border-border bg-surface-2/50 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-main">
                        Module {idx + 1}: {mod.title}
                      </h3>
                      <span className="text-xs text-muted">{mod.lessons?.length ?? 0} lessons</span>
                    </div>
                    {mod.lessons && mod.lessons.length > 0 && (
                      <ul className="space-y-1.5 pl-2 border-l-2 border-border text-xs text-muted">
                        {mod.lessons.map((l) => (
                          <li key={l.id} className="flex items-center justify-between gap-2 pl-2">
                            <span className="text-main">{l.title}</span>
                            {l.required === false && <span className="text-[11px] text-muted">Optional</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}

                {moduleCount === 0 && (
                  <p className="text-sm text-muted">Syllabus modules will be posted by the instructor soon.</p>
                )}
              </div>
            </section>
          </div>

          {/* Sticky Enrollment Card Sidebar */}
          <div className="lg:col-span-4">
            <div className="sticky top-24 rounded-3xl border border-border bg-surface p-7 shadow-lg space-y-6">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Enrollment Option
                </span>
                <p className="font-serif text-2xl font-bold text-main mt-1 capitalize">
                  {course.enrollment === "open" ? "Free & Open Access" : `${course.enrollment} Enrollment`}
                </p>
              </div>

              <div className="space-y-3 text-sm text-muted">
                <div className="flex items-center gap-2.5">
                  <span className="text-success">✓</span>
                  <span>Full lifetime access to lesson content</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-success">✓</span>
                  <span>Integrated adaptive study planner</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-success">✓</span>
                  <span>Assignment submissions & grading</span>
                </div>
              </div>

              <div className="border-t border-border pt-6">
                {!token && (
                  <Link href="/login" className="block">
                    <GlowButton variant="primary" size="lg" className="w-full">
                      Log in to enroll
                    </GlowButton>
                  </Link>
                )}

                {token && role === "student" && enrollmentStatus === "active" && (
                  <Link href={`/student/courses/${course.id}`} className="block">
                    <GlowButton variant="primary" size="lg" className="w-full">
                      Open course &rarr;
                    </GlowButton>
                  </Link>
                )}

                {token && role === "student" && enrollmentStatus === "pending" && (
                  <div className="rounded-xl border border-warning/30 bg-warning-subtle p-4 text-center">
                    <p className="text-xs font-bold text-warning uppercase tracking-wider">Status: Pending</p>
                    <p className="text-sm text-main mt-1">Your enrollment request is awaiting instructor approval.</p>
                  </div>
                )}

                {token && role === "student" && !enrollmentStatus && course.enrollment !== "restricted" && (
                  <form action={enrollInCourse}>
                    <input type="hidden" name="course_id" value={course.id} />
                    <GlowButton variant="primary" size="lg" className="w-full">
                      {course.enrollment === "open" ? "Enroll Now Free" : "Request Enrollment"}
                    </GlowButton>
                  </form>
                )}

                {token && role === "student" && !enrollmentStatus && course.enrollment === "restricted" && (
                  <p className="text-center text-sm text-muted">
                    Enrollment in this course is restricted. Contact your institution or instructor.
                  </p>
                )}

                {token && role && role !== "student" && (
                  <p className="text-center text-xs text-muted">
                    Logged in as {role}. Enrollment is for students.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
