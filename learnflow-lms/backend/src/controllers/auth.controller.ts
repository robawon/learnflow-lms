import { NextFunction, Request, Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env";
import type { AuthenticatedRequest } from "../middleware/auth";
import {
  checkLoginLockout,
  clearLoginFailures,
  isAdminProvisioningConfigured,
  recordLoginFailure,
  resolveAccountForLogin,
} from "../services/adminAccounts";
import { AppError } from "../utils/errors";

const GENERIC_LOGIN_ERROR = "Invalid ID, email, or password.";

// Public login endpoint accepting either an institutional user_code or an email address.
// Uses generic errors and progressive lockout to prevent account enumeration and brute force.
export async function loginByIdentifier(req: Request, res: Response, next: NextFunction) {
  try {
    const { identifier, password } = req.body as { identifier: string; password: string };
    const ip = req.ip || req.socket.remoteAddress || "unknown";

    const lockedSeconds = await checkLoginLockout(identifier, ip);
    if (lockedSeconds > 0) {
      throw new AppError(
        429,
        "LOGIN_LOCKED",
        `Too many failed attempts. Try again in ${Math.max(1, Math.ceil(lockedSeconds / 60))} minute(s).`
      );
    }

    let authEmail = identifier.trim();
    let preResolvedStatus: string | null = null;
    let preResolvedMustChange = false;

    if (isAdminProvisioningConfigured()) {
      const resolved = await resolveAccountForLogin(identifier);
      if (!resolved) {
        await recordLoginFailure(identifier, ip);
        throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR);
      }
      authEmail = resolved.auth_email;
      preResolvedStatus = resolved.status;
      preResolvedMustChange = resolved.must_change_password;
    } else if (!authEmail.includes("@")) {
      throw new AppError(
        503,
        "ID_LOGIN_NOT_CONFIGURED",
        "ID login requires SUPABASE_SERVICE_ROLE_KEY on the backend. Please sign in with your email for now."
      );
    }

    const tempClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await tempClient.auth.signInWithPassword({
      email: authEmail,
      password,
    });

    if (error || !data.session || !data.user) {
      await recordLoginFailure(identifier, ip);
      throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR);
    }

    if (preResolvedStatus === "suspended") {
      throw new AppError(403, "ACCOUNT_SUSPENDED", "Your account has been suspended.");
    }

    await clearLoginFailures(identifier, ip);

    // Load live profile using the newly issued user access token (respects RLS).
    const authedClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
    });
    const profileRes = await authedClient
      .from("profiles")
      .select("id, full_name, email, contact_email, user_code, role, status, department_id, must_change_password")
      .eq("id", data.user.id)
      .maybeSingle();

    const profile = profileRes.data;
    if (profile?.status === "suspended") {
      throw new AppError(403, "ACCOUNT_SUSPENDED", "Your account has been suspended.");
    }

    res.json({
      data: {
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        },
        user: {
          id: data.user.id,
          email: profile?.email ?? data.user.email ?? authEmail,
          contact_email: profile?.contact_email ?? null,
          user_code: profile?.user_code ?? null,
          full_name: profile?.full_name ?? data.user.user_metadata?.full_name ?? "LearnFlow User",
          role: profile?.role ?? "student",
          status: profile?.status ?? "active",
          department_id: profile?.department_id ?? null,
          must_change_password: Boolean(profile?.must_change_password ?? preResolvedMustChange),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

// Authenticated endpoint called right after a user updates their password via Supabase Auth
// to clear profiles.must_change_password via SECURITY DEFINER RPC.
export async function completePasswordChange(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const { data, error } = await req.supabase!.rpc("complete_password_change");
    if (error) {
      throw new AppError(400, "PASSWORD_CHANGE_FLAG_FAILED", error.message);
    }
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
