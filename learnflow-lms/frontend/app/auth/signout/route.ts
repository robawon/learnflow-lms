import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  clearAccessTokenCookie,
  clearSavedAccountsCookie,
  getSupabasePublicConfig,
  readSavedAccounts,
  verifySameOriginRequest,
  writeSavedAccountsCookie,
} from "@/lib/auth/savedAccountsCookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /auth/signout
// Supports scope="current" (default: signs out active user & keeps other remembered accounts)
// and scope="all" (revokes current + remembered sessions and clears the encrypted cookie).
export async function POST(request: NextRequest) {
  if (!verifySameOriginRequest(request)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Cross-origin sign-out requests are not allowed." } },
      { status: 403 }
    );
  }

  let scope: "current" | "all" = "current";
  const contentType = request.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      const json = (await request.json()) as { scope?: unknown };
      if (json?.scope === "all") scope = "all";
    } else if (
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data")
    ) {
      const form = await request.formData();
      if (form.get("scope") === "all") scope = "all";
    }
  } catch {
    // Default safely to "current".
  }

  const supabase = createClient();
  const {
    data: { user: activeUser },
  } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  const savedAccounts = readSavedAccounts(request);

  if (scope === "all") {
    // Globally sign out active session.
    await supabase.auth.signOut({ scope: "global" }).catch(() => undefined);

    // Best-effort revoke every other remembered refresh token stored on this device.
    const config = getSupabasePublicConfig();
    if (config && savedAccounts.length > 0) {
      await Promise.allSettled(
        savedAccounts.map(async (acc) => {
          if (activeUser && acc.id === activeUser.id) return;
          const client = createSupabaseJsClient(config.url, config.anonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const refreshed = await client.auth.refreshSession({ refresh_token: acc.rt });
          if (refreshed.data.session) {
            await client.auth.signOut({ scope: "global" });
          }
        })
      );
    }
  } else {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }

  const wantsJson = request.headers.get("accept")?.includes("application/json") ?? false;
  const response = wantsJson
    ? NextResponse.json({ data: { signedOut: true, scope } })
    : NextResponse.redirect(new URL("/login", request.url), { status: 302 });

  clearAccessTokenCookie(request, response);

  if (scope === "all") {
    clearSavedAccountsCookie(request, response);
  } else if (activeUser && savedAccounts.length > 0) {
    // Remove only the signed-out account; leave other remembered accounts intact.
    const remaining = savedAccounts.filter((acc) => acc.id !== activeUser.id);
    writeSavedAccountsCookie(request, response, remaining);
  }

  return response;
}
