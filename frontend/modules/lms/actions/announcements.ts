"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formText, withFlash } from "@/lib/utils";

// Goes back to the instructor's announcements page with a message or an error.
function back(courseId: string, kind: "msg" | "error", message: string): never {
  redirect(withFlash(`/instructor/courses/${courseId}/announcements`, kind, message));
}

// Server action: posts an announcement to a course.
export async function createAnnouncement(formData: FormData) {
  const supabase = createClient();
  const courseId = String(formData.get("course_id"));
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const title = formText(formData, "title");
  if (!title) back(courseId, "error", "Title is required");

  const { error } = await supabase.from("announcements").insert({
    course_id: courseId,
    author_id: user.id,
    title,
    body: formText(formData, "body"),
  });
  if (error) back(courseId, "error", error.message);
  back(courseId, "msg", "Announcement posted");
}

// Server action: deletes an announcement.
export async function deleteAnnouncement(formData: FormData) {
  const supabase = createClient();
  const courseId = String(formData.get("course_id"));
  const { error } = await supabase.from("announcements").delete().eq("id", String(formData.get("id")));
  if (error) back(courseId, "error", error.message);
  back(courseId, "msg", "Announcement deleted");
}