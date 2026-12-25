import type { SupabaseClient, User } from "@supabase/supabase-js";
import { profileRepository } from "../repositories/profile.repository";
import { fileRepository } from "../repositories/file.repository";
import { AppError, badRequest, mapSupabaseError, notFound } from "../utils/errors";

export class ProfileService {
  // Returns the current authenticated user's profile and signed avatar URL.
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

    return {
      ...profile,
      avatar_signed_url: avatarSignedUrl,
      latest_application: null,
    };
  }

  // Ensures an admin-provisioned account has its profile row; blocks self-signup profile creation.
  async ensureOwnProfile(supabase: SupabaseClient, user: User) {
    const existingRes = await profileRepository.findByIdWithError(supabase, user.id);
    if (existingRes.data) {
      return {
        ...existingRes.data,
        avatar_signed_url: null,
        latest_application: null,
        created: false,
      };
    }

    if (existingRes.error && existingRes.error.code !== "PGRST116") {
      throw mapSupabaseError(existingRes.error, "Could not verify user profile");
    }

    // Only admin-provisioned accounts carry the raw_app_meta_data marker.
    const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
    if (appMeta.provisioned_by_admin !== true) {
      throw new AppError(
        403,
        "SELF_REGISTRATION_DISABLED",
        "Self-registration is disabled. Accounts must be issued by an administrator."
      );
    }

    // Delegate strictly to the SECURITY DEFINER RPC (which also verifies raw_app_meta_data).
    const rpcRes = await profileRepository.ensureOwnProfileViaRpc(supabase);
    if (rpcRes.data) {
      return {
        ...rpcRes.data,
        avatar_signed_url: null,
        latest_application: null,
        created: true,
      };
    }

    throw new AppError(
      409,
      "PROFILE_SETUP_REQUIRED",
      "Your account profile could not be initialized yet. Please contact your administrator."
    );
  }

  // Updates editable profile fields for the authenticated user (never role, status, department_id, or user_code).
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
