import { createClient, SupabaseClient, User } from "@supabase/supabase-js";
import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import type { Profile, UserRole } from "../types/models";
import { forbidden, unauthorized } from "../utils/errors";

// Extends Express Request with per-request authenticated Supabase client, auth user, and profile.
export interface AuthenticatedRequest extends Request {
  supabase?: SupabaseClient;
  user?: User;
  accessToken?: string;
  profile?: Profile;
}

// Creates a per-request Supabase client that forwards the user's Bearer token so RLS stays enforced.
export function createUserSupabaseClient(accessToken?: string): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    ...(accessToken
      ? {
          global: {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        }
      : {}),
  });
}

// Loads the current user's profile row using the per-request Supabase client.
async function loadUserProfile(supabase: SupabaseClient, userId: string): Promise<Profile | null> {
  const extendedCols =
    "id, full_name, email, contact_email, user_code, role, status, requested_role, department, department_id, study_year, bio, avatar_url, must_change_password, created_by, created_at";
  const legacyCols =
    "id, full_name, email, role, status, requested_role, department, study_year, bio, avatar_url, created_at";

  const first = await supabase.from("profiles").select(extendedCols).eq("id", userId).single();
  if (!first.error && first.data) {
    return first.data as Profile;
  }

  const fallback = await supabase.from("profiles").select(legacyCols).eq("id", userId).single();
  return (fallback.data as Profile | null) ?? null;
}

// Middleware that requires a valid Supabase Bearer token and attaches req.supabase, req.user, and req.profile.
export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw unauthorized("Missing or invalid Authorization header");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw unauthorized("Empty access token");
    }

    const supabase = createUserSupabaseClient(token);
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);

    if (error || !user) {
      throw unauthorized("Invalid or expired access token");
    }

    req.supabase = supabase;
    req.user = user;
    req.accessToken = token;
    req.profile = (await loadUserProfile(supabase, user.id)) ?? undefined;
    next();
  } catch (err) {
    next(err);
  }
}

// Middleware that requires the authenticated user's account status to be 'active'.
export function requireActive(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  const profile = req.profile;
  if (!profile) {
    return next(forbidden("User profile not found", "PROFILE_MISSING"));
  }
  if (profile.status === "pending") {
    return next(forbidden("Your account is awaiting administrator approval", "ACCOUNT_PENDING"));
  }
  if (profile.status === "rejected") {
    return next(forbidden("Your instructor application was not approved", "ACCOUNT_REJECTED"));
  }
  if (profile.status === "suspended") {
    return next(forbidden("Your account has been suspended", "ACCOUNT_SUSPENDED"));
  }
  if (profile.status !== "active") {
    return next(forbidden("Account is not active", "ACCOUNT_INACTIVE"));
  }
  next();
}

// Middleware factory that requires an active account with one of the allowed roles.
export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    requireActive(req, res, (activeErr) => {
      if (activeErr) return next(activeErr);
      if (!req.profile || !roles.includes(req.profile.role)) {
        return next(forbidden(`Requires role: ${roles.join(" or ")}`, "INSUFFICIENT_ROLE"));
      }
      next();
    });
  };
}

// Middleware for public routes that optionally attaches an authenticated client if a token is present.
export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) {
        const supabase = createUserSupabaseClient(token);
        const {
          data: { user },
        } = await supabase.auth.getUser(token);
        if (user) {
          req.supabase = supabase;
          req.user = user;
          req.accessToken = token;
          req.profile = (await loadUserProfile(supabase, user.id)) ?? undefined;
          return next();
        }
      }
    }
    req.supabase = createUserSupabaseClient();
    next();
  } catch (err) {
    next(err);
  }
}
