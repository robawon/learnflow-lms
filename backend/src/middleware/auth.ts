import { createClient, SupabaseClient, User } from "@supabase/supabase-js";
import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { unauthorized } from "../utils/errors";

// Extends Express Request with per-request authenticated Supabase client and user.
export interface AuthenticatedRequest extends Request {
  supabase?: SupabaseClient;
  user?: User;
  accessToken?: string;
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

// Middleware that requires a valid Supabase Bearer token and attaches req.supabase and req.user.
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
    next();
  } catch (err) {
    next(err);
  }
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
