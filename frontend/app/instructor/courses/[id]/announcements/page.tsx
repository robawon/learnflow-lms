import Link from "next/link";
import { notFound } from "next/navigation";
import Flash from "@/components/ui/Flash";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { createAnnouncement, deleteAnnouncement } from "@/modules/lms/actions/announcements";

// Instructor page for a course's announcements: a form to post one and the list of posted ones.
export default async function CourseAnnouncements({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { msg?: string; error?: string };
}) {
  const supabase = createClient();

  const { data: course } = await supabase.from("courses").select("id,title").eq("id", params.id).single();
  if (!course) notFound();

  const { data } = await supabase
    .from("announcements")
    .select("id,title,body,created_at")
    .eq("course_id", params.id)
    .order("created_at", { ascending: false });
  const announcements = data ?? [];

  return (
    <div className="space-y-6">
      <Link href={`/instructor/courses/${course.id}`} className="text-sm font-medium text-water-700">
        &larr; Back to {course.title}
      </Link>
      <h1 className="text-2xl font-semibold">Announcements</h1>

      <Flash msg={searchParams.msg} error={searchParams.error} />

      <form action={createAnnouncement} className="card max-w-2xl space-y-3">
        <h2 className="font-semibold">New announcement</h2>
        <input type="hidden" name="course_id" value={course.id} />
        <input name="title" placeholder="Title" required className="input" />
        <textarea name="body" rows={4} placeholder="Message" className="input" />
        <button className="btn">Post announcement</button>
      </form>

      <div className="space-y-3">
        {announcements.map((a) => (
          <div key={a.id} className="card flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-medium">{a.title}</h2>
              <p className="text-sm text-slate-500">{formatDateTime(a.created_at)}</p>
              {a.body && <p className="mt-2 whitespace-pre-wrap text-sm">{a.body}</p>}
            </div>
            <form action={deleteAnnouncement}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="course_id" value={course.id} />
              <button className="btn-danger">Delete</button>
            </form>
          </div>
        ))}
        {announcements.length === 0 && <p className="text-slate-500">No announcements yet.</p>}
      </div>
    </div>
  );
}