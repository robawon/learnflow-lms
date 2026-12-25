import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  fetchBackendProfile,
  getSupabasePublicConfig,
  readSavedAccounts,
  setAccessTokenCookie,
  upsertSavedAccount,
  verifySameOriginRequest,
  writeSavedAccountsCookie,
} from "@/lib/auth/savedAccountsCookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Verifies the user's Supabase access token, sets the compact HTTP-only access cookie,
// and optionally remembers (or rotates) the account in the encrypted httpOnly switcher cookie.
export async function POST(request: NextRequest) {
  try {
    if (!verifySameOriginRequest(request)) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Cross-origin session requests are not allowed." } },
        { status: 403 }
      );
    }

    const config = getSupabasePublicConfig();
    if (!config) {
      return NextResponse.json(
        { error: { code: "CONFIG_ERROR", message: "Supabase environment variables are not configured." } },
        { status: 500 }
      );
    }

    let body: {
      access_token?: unknown;
      refresh_token?: unknown;
      remember?: unknown;
    } | null = null;
    try {
      body = (await request.json()) as {
        access_token?: unknown;
        refresh_token?: unknown;
        remember?: unknown;
      };
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid JSON payload." } },
        { status: 400 }
      );
    }

    const accessToken = typeof body?.access_token === "string" ? body.access_token.trim() : "";
    const refreshToken = typeof body?.refresh_token === "string" ? body.refresh_token.trim() : "";
    const remember = body?.remember === true;

    if (!accessToken) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Missing access token." } },
        { status: 400 }
      );
    }

    const supabase = createClient(config.url, config.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error || !data.user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: error?.message || "Invalid or expired session token." } },
        { status: 401 }
      );
    }

    const response = NextResponse.json({
      data: { userId: data.user.id },
    });

    setAccessTokenCookie(request, response, accessToken);

    // Save in encrypted cookie only when explicitly opted in, OR silently rotate if already remembered.
    if (refreshToken) {
      const existing = readSavedAccounts(request);
      const alreadySaved = existing.some((a) => a.id === data.user.id);
      if (remember || alreadySaved) {
        const profile = await fetchBackendProfile(accessToken);
        const canSave = !profile || (profile.status !== "suspended" && profile.status !== "rejected");
        if (canSave) {
          const updated = upsertSavedAccount(existing, {
            id: data.user.id,
            rt: refreshToken,
            n:
              profile?.full_name ||
              (typeof data.user.user_metadata?.full_name === "string"
                ? data.user.user_metadata.full_name
                : "") ||
              "LearnFlow User",
            e: profile?.email ?? data.user.email ?? null,
            c: profile?.user_code ?? null,
            r: profile?.role ?? "student",
            s: profile?.status ?? "active",
          });
          writeSavedAccountsCookie(request, response, updated);
        } else {
          // Account is suspended or inactive — prune it if previously saved.
          writeSavedAccountsCookie(
            request,
            response,
            existing.filter((a) => a.id !== data.user.id)
          );
        }
      }
    }

    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error while saving session.";
    return NextResponse.json({ error: { code: "SERVER_ERROR", message } }, { status: 500 });
  }
}
