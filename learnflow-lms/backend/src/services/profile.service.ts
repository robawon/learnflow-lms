import type { SupabaseClient } from "@supabase/supabase-js";
import { profileRepository } from "../repositories/profile.repository";
import { instructorApplicationRepository } from "../repositories/instructorApplication.repository";
import { fileRepository } from "../repositories/file.repository";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";

export class ProfileService {
  // Returns the current authenticated user's profile, signed avatar URL, and latest instructor application if any.
  async getMe(supabase: SupabaseClient, userId: string) {
    const { data: profile, error } = await profileRepository.findByIdWithError(supabase, userId);
    if (error) {
      if (error.code === "PGRST116") {
        throw notFound("User profile not found in public.profiles for this account");
      }
      throw mapSupabaseError(error, "Could not load user profile");
    }
    if (!profile) {
      throw notFound("User profile not found");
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
