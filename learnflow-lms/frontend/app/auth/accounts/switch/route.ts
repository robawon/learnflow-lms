import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  fetchBackendProfile,
  getSupabasePublicConfig,
  hasPersistentEncryptionKey,
  readSavedAccounts,
  setAccessTokenCookie,
  toPublicSavedAccounts,
  upsertSavedAccount,
  verifySameOriginRequest,
  writeSavedAccountsCookie,
} from "@/lib/auth/savedAccountsCookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /auth/accounts/switch — passwordlessly switches to a remembered account using its
// encrypted refresh token, keeps the leaving account's latest refresh token fresh, and prunes dead/suspended entries.
export async function POST(request: NextRequest) {
  if (!verifySameOriginRequest(request)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Cross-origin switch requests are not allowed." } },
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
    userId?: unknown;
    current_access_token?: unknown;
    current_refresh_token?: unknown;
  } | null = null;
  try {
    body = (await request.json()) as {
      userId?: unknown;
      current_access_token?: unknown;
      current_refresh_token?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid JSON payload." } },
      { status: 400 }
    );
  }

  const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
  const currentAccessToken =
    typeof body?.current_access_token === "string" ? body.current_access_token.trim() : "";
  const currentRefreshToken =
    typeof body?.current_refresh_token === "string" ? body.current_refresh_token.trim() : "";
  if (!userId) {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Missing target account ID." } },
      { status: 400 }
    );
  }

  let existing = readSavedAccounts(request);
  const target = existing.find((a) => a.id === userId);
  if (!target) {
    return NextResponse.json(
      {
        error: { code: "NOT_FOUND", message: "That account is not saved on this device." },
        persistentKey: hasPersistentEncryptionKey(),
      },
      { status: 404 }
    );
  }

  const supabase = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Refresh the leaving account's stored refresh token if it is already remembered (prevents stale token revocation).
  if (currentAccessToken && currentRefreshToken) {
    const currentUserRes = await supabase.auth.getUser(currentAccessToken).catch(() => null);
    const currentUser = currentUserRes?.data?.user;
    if (currentUser && currentUser.id !== target.id && existing.some((a) => a.id === currentUser.id)) {
      const prev = existing.find((a) => a.id === currentUser.id)!;
      existing = upsertSavedAccount(existing, {
        id: prev.id,
        rt: currentRefreshToken,
        n: prev.n,
        e: prev.e,
        c: prev.c,
        r: prev.r,
        s: prev.s,
      });
    }
  }

  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: target.rt,
  });

  if (error || !data.session || !data.user || data.user.id !== target.id) {
    const remaining = existing.filter((a) => a.id !== userId);
    const res = NextResponse.json(
      {
        error: {
          code: "SAVED_SESSION_EXPIRED",
          message: "This saved session expired or was revoked. Please sign in again.",
        },
        accounts: toPublicSavedAccounts(remaining),
        persistentKey: hasPersistentEncryptionKey(),
      },
      { status: 401 }
    );
    writeSavedAccountsCookie(request, res, remaining);
    return res;
  }

  // Re-verify live account status via backend so suspended/deactivated users cannot switch back in.
  const profile = await fetchBackendProfile(data.session.access_token);
  if (profile && (profile.status === "suspended" || profile.status === "rejected")) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    const remaining = existing.filter((a) => a.id !== userId);
    const res = NextResponse.json(
      {
        error: {
          code: "ACCOUNT_UNAVAILABLE",
          message: "This account is suspended or inactive and has been removed from this device.",
        },
        accounts: toPublicSavedAccounts(remaining),
        persistentKey: hasPersistentEncryptionKey(),
      },
      { status: 403 }
    );
    writeSavedAccountsCookie(request, res, remaining);
    return res;
  }

  // Store the freshly rotated refresh token and live profile metadata back into the encrypted cookie.
  const updated = upsertSavedAccount(existing, {
    id: data.user.id,
    rt: data.session.refresh_token,
    n: profile?.full_name ?? target.n,
    e: profile?.email ?? data.user.email ?? target.e,
    c: profile?.user_code ?? target.c,
    r: profile?.role ?? target.r,
    s: profile?.status ?? "active",
  });

  const res = NextResponse.json({
    data: {
      user: {
        id: data.user.id,
        full_name: profile?.full_name ?? target.n,
        email: profile?.email ?? data.user.email ?? target.e ?? "",
        user_code: profile?.user_code ?? target.c,
        role: profile?.role ?? target.r,
        status: profile?.status ?? "active",
        must_change_password: Boolean(profile?.must_change_password),
      },
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      },
      accounts: toPublicSavedAccounts(updated),
      persistentKey: hasPersistentEncryptionKey(),
    },
  });

  setAccessTokenCookie(request, res, data.session.access_token);
  writeSavedAccountsCookie(request, res, updated);
  return res;
}
