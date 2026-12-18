import type { Announcement } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import {
  createAnnouncement,
  deleteAnnouncement,
  updateAnnouncement,
} from "@/modules/lms/actions/announcements";

// Instructor course announcements panel: lists, posts, edits, and deletes course announcements.
export default function CourseAnnouncementsPanel({
  courseId,
  announcements,
}: {
  courseId: string;
  announcements: Announcement[];
}) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-main">Course announcements</h2>
        <p className="text-xs text-muted">
          Posting an announcement notifies all actively enrolled students.
        </p>
      </div>

      <form action={createAnnouncement} className="card space-y-3">
        <input type="hidden" name="course_id" value={courseId} />
        <input
          name="title"
          placeholder="Announcement headline"
          required
          className="input"
        />
        <textarea
          name="body"
          rows={3}
          placeholder="Share updates, exam reminders, or schedule changes..."
          className="input"
        />
        <button type="submit" className="btn">
          Post announcement
        </button>
      </form>

      <div className="space-y-3">
        {announcements.map((a) => (
          <div key={a.id} className="card space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-main">{a.title}</h3>
                <p className="text-xs text-muted">{formatDateTime(a.created_at)}</p>
              </div>
              <form action={deleteAnnouncement}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="course_id" value={courseId} />
                <button type="submit" className="btn-danger text-xs">
                  Delete
                </button>
              </form>
            </div>

            {a.body && <p className="text-sm text-muted whitespace-pre-wrap">{a.body}</p>}

            <details className="rounded-xl border border-border/60 bg-surface-2/50 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-primary">
                Edit announcement
              </summary>
              <form action={updateAnnouncement} className="mt-3 space-y-2">
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="course_id" value={courseId} />
                <input name="title" defaultValue={a.title} required className="input" />
                <textarea name="body" rows={3} defaultValue={a.body ?? ""} className="input" />
                <button type="submit" className="btn-ghost text-xs">
                  Save changes
                </button>
              </form>
            </details>
          </div>
        ))}
        {announcements.length === 0 && (
          <p className="text-sm text-muted">No announcements posted yet.</p>
        )}
      </div>
    </section>
  );
}
