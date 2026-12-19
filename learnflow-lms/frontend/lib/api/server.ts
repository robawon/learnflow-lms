import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { PaginationMeta } from "@/lib/types";
import { apiFetch, apiFetchPaginated } from "./client";

// Retrieves the current Supabase session access token on the server (falling back to the compact HTTP-only cookie).
export async function getServerAccessToken(): Promise<string | null> {
  try {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      return session.access_token;
    }
  } catch {
    // Fall through to the compact HTTP-only cookie when SSR Supabase client cannot read the session.
  }
  return cookies().get("lf_access_token")?.value ?? null;
}

// Server-side API fetch helper that forwards the user's Supabase Bearer token to BACKEND_URL.
export async function serverApiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const token = options.token !== undefined ? options.token : await getServerAccessToken();
  return apiFetch<T>(path, { ...options, token });
}

// Server-side paginated API fetch helper forwarding the user's Supabase Bearer token.
export async function serverApiFetchPaginated<T, M = PaginationMeta>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<{ data: T[]; meta: M }> {
  const token = options.token !== undefined ? options.token : await getServerAccessToken();
  return apiFetchPaginated<T, M>(path, { ...options, token });
}
