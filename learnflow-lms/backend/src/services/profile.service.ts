import type { SupabaseClient, User } from "@supabase/supabase-js";
import { profileRepository } from "../repositories/profile.repository";
import { instructorApplicationRepository } from "../repositories/instructorApplication.repository";
import { fileRepository } from "../repositories/file.repository";
import { AppError, badRequest, mapSupabaseError, notFound } from "../utils/errors";

// Reads a trimmed string field from Supabase Auth user_metadata.
function metaText(meta: Record<string, unknown>, key: string): string | null {
  const raw = meta[key];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export class ProfileService {
  // Returns the current authenticated user's profile, signed avatar URL, and latest instructor application if any.
  async getMe(supabase: SupabaseClient, userId: string) {
    const { data: profile, error } = await profileRepository.findByIdWithError(supabase, userId);
    if (error) {
      if (error.code === "PGRST116") {
        throw notFound("User profile not found in public.profiles for this account", "PROFILE_MISSING");
      }
      throw mapSupabaseError(error, "Could not load user profile");
    }
    if (!profile) {
      throw notFound("User profile not found", "PROFILE_MISSING");
    }

    let avatarSignedUrl: string | null = null;
    if (profile.avatar_url) {
      const { data: signed } = await fileRepository.createSignedDownloadUrl(
        supabase,
        "avatars",
        profile.avatar_url,
        3600
      );
      avatarSignedUrl = signed?.signedUrl ?? null;
    }

    const { data: latestApp } = await instructorApplicationRepository.findLatestByUser(supabase, userId);

    return {
      ...profile,
      avatar_signed_url: avatarSignedUrl,
      latest_application: latestApp ?? null,
    };
  }

  // Ensures the authenticated user has a profile row, creating it only when missing from Auth metadata (never client body).
  async ensureOwnProfile(supabase: SupabaseClient, user: User) {
    const existingRes = await profileRepository.findByIdWithError(supabase, user.id);
    if (existingRes.data) {
      const { data: latestApp } = await instructorApplicationRepository.findLatestByUser(supabase, user.id);
      return {
        ...existingRes.data,
        avatar_signed_url: null,
        latest_application: latestApp ?? null,
        created: false,
      };
    }

    if (existingRes.error && existingRes.error.code !== "PGRST116") {
      throw mapSupabaseError(existingRes.error, "Could not verify user profile");
    }

    // Prefer the SECURITY DEFINER RPC so profile creation works cleanly under RLS without service_role.
    const rpcRes = await profileRepository.ensureOwnProfileViaRpc(supabase);
    if (rpcRes.data) {
      const { data: latestApp } = await instructorApplicationRepository.findLatestByUser(supabase, user.id);
      return {
        ...rpcRes.data,
        avatar_signed_url: null,
        latest_application: latestApp ?? null,
        created: true,
      };
    }

    const rpcMissing =
      rpcRes.error?.code === "42883" ||
      rpcRes.error?.code === "PGRST202" ||
      (rpcRes.error?.message ?? "").toLowerCase().includes("ensure_own_profile");

    if (!rpcMissing && rpcRes.error) {
      throw mapSupabaseError(rpcRes.error, "Could not finish setting up your account");
    }

    // Fallback insert strictly from verified Supabase Auth user fields (always role 'student').
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const requestedRole: "student" | "instructor" =
      metaText(meta, "requested_role") === "instructor" ? "instructor" : "student";
    const status: "active" | "pending" = requestedRole === "instructor" ? "pending" : "active";

    const insertRes = await profileRepository.insertOwnProfileFallback(supabase, {
      id: user.id,
      email: user.email ?? null,
      full_name: metaText(meta, "full_name") ?? user.email ?? "User",
      requested_role: requestedRole,
      status,
      department: metaText(meta, "department"),
      study_year: metaText(meta, "study_year"),
      bio: metaText(meta, "bio"),
    });

    if (insertRes.error || !insertRes.data) {
      if (insertRes.error?.code === "23505") {
        const retryRes = await profileRepository.findByIdWithError(supabase, user.id);
        if (retryRes.data) {
          return {
            ...retryRes.data,
            avatar_signed_url: null,
            latest_application: null,
            created: false,
          };
        }
      }
      throw new AppError(
        409,
        "PROFILE_SETUP_REQUIRED",
        "We are finishing setting up your account. Please ask an administrator to run supabase/09_ensure_profile_rpc.sql and recreate the sign-up trigger."
      );
    }

    return {
      ...insertRes.data,
      avatar_signed_url: null,
      latest_application: null,
      created: true,
    };
  }

  // Updates editable profile fields for the authenticated user (never role, status, or requested_role).
  async updateOwnProfile(
    supabase: SupabaseClient,
    userId: string,
    payload: {
      full_name?: string;
      bio?: string | null;
      department?: string | null;
      study_year?: string | null;
      avatar_url?: string | null;
    }
  ) {
    if (payload.avatar_url && !payload.avatar_url.startsWith(`${userId}/`)) {
      throw badRequest("Invalid avatar storage path");
    }

    const { data, error } = await profileRepository.updateOwn(supabase, userId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update profile");
    }
    return data;
  }
}

export const profileService = new ProfileService();
