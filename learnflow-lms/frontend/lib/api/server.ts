import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { PaginationMeta, Profile } from "@/lib/types";
import { apiFetch, apiFetchPaginated, apiFetchRaw, isProfileMissingError } from "./client";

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

// Server-side API fetch helper returning the full JSON envelope without unwrapping .data.
export async function serverApiFetchRaw<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const token = options.token !== undefined ? options.token : await getServerAccessToken();
  return apiFetchRaw<T>(path, { ...options, token });
}

// Server-side paginated API fetch helper forwarding the user's Supabase Bearer token.
export async function serverApiFetchPaginated<T, M = PaginationMeta>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<{ data: T[]; meta: M }> {
  const token = options.token !== undefined ? options.token : await getServerAccessToken();
  return apiFetchPaginated<T, M>(path, { ...options, token });
}

// Fetches the current user's profile on the server and automatically calls POST /me/ensure-profile once when missing.
export async function getOrEnsureServerProfile(
  token: string
): Promise<{ profile: Profile | null; missing: boolean; error?: string }> {
  try {
    const profile = await serverApiFetch<Profile>("/me", { token });
    return { profile, missing: false };
  } catch (err) {
    if (!isProfileMissingError(err)) {
      return {
        profile: null,
        missing: false,
        error: err instanceof Error ? err.message : "Could not load your profile from the backend API.",
      };
    }

    try {
      const ensured = await serverApiFetch<Profile>("/me/ensure-profile", {
        method: "POST",
        token,
      });
      return { profile: ensured, missing: false };
    } catch (ensureErr) {
      return {
        profile: null,
        missing: true,
        error:
          ensureErr instanceof Error
            ? ensureErr.message
            : "We are finishing setting up your account. Please try again in a moment.",
      };
    }
  }
}
