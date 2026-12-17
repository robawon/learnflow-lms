"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { withFlash } from "@/lib/utils";

// Server action for the login form: signs in via Supabase Auth and routes through /dashboard.
export async function login(formData: FormData) {
  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (error) redirect(withFlash("/login", "error", error.message));
  redirect("/dashboard");
}
