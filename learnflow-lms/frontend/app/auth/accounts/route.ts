import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  fetchBackendProfile,
  getSupabasePublicConfig,
  hasPersistentEncryptionKey,
  readSavedAccounts,
  toPublicSavedAccounts,
  upsertSavedAccount,
  verifySameOriginRequest,
  writeSavedAccountsCookie,
} from "@/lib/auth/savedAccountsCookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /auth/accounts — returns safe metadata for remembered accounts (never returns tokens).
export async function GET(request: NextRequest) {
  const accounts = readSavedAccounts(request);
  return NextResponse.json({
    data: toPublicSavedAccounts(accounts),
    persistentKey: hasPersistentEncryptionKey(),
  });
}

// POST /auth/accounts — explicitly opts in a verified session into the encrypted device cookie
// (or silently rotates an existing entry when onlyIfSaved is true).
export async function POST(request: NextRequest) {
  if (!verifySameOriginRequest(request)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Cross-origin requests are not allowed." } },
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

  let body: { access_token?: unknown; refresh_token?: unknown; onlyIfSaved?: unknown } | null = null;
  try {
    body = (await request.json()) as {
      access_token?: unknown;
      refresh_token?: unknown;
      onlyIfSaved?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid JSON payload." } },
      { status: 400 }
    );
  }

  const accessToken = typeof body?.access_token === "string" ? body.access_token.trim() : "";
  const refreshToken = typeof body?.refresh_token === "string" ? body.refresh_token.trim() : "";
  const onlyIfSaved = body?.onlyIfSaved === true;

  if (!accessToken || !refreshToken) {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Missing session tokens." } },
      { status: 400 }
    );
  }

  const supabase = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Invalid or expired session." } },
      { status: 401 }
    );
  }

  const existing = readSavedAccounts(request);
  if (onlyIfSaved && !existing.some((a) => a.id === data.user.id)) {
    return NextResponse.json({
      data: toPublicSavedAccounts(existing),
      persistentKey: hasPersistentEncryptionKey(),
    });
  }

  const profile = await fetchBackendProfile(accessToken);
  if (profile && (profile.status === "suspended" || profile.status === "rejected")) {
    return NextResponse.json(
      { error: { code: "ACCOUNT_UNAVAILABLE", message: "Only active accounts can be remembered." } },
      { status: 403 }
    );
  }

  const updated = upsertSavedAccount(existing, {
    id: data.user.id,
    rt: refreshToken,
    n:
      profile?.full_name ||
      (typeof data.user.user_metadata?.full_name === "string" ? data.user.user_metadata.full_name : "") ||
      "LearnFlow User",
    e: profile?.email ?? data.user.email ?? null,
    c: profile?.user_code ?? null,
    r: profile?.role ?? "student",
    s: profile?.status ?? "active",
  });

  const response = NextResponse.json({
    data: toPublicSavedAccounts(updated),
    persistentKey: hasPersistentEncryptionKey(),
  });
  writeSavedAccountsCookie(request, response, updated);
  return response;
}
