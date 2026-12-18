import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FALLBACK_COOKIE = "lf_access_token";

// Verifies the user's Supabase access token and stores it in a compact HTTP-only cookie
// so proxy header limits (4 KB) and iframe SameSite restrictions never cause HTTP 502 or lost sessions.
export async function POST(request: NextRequest) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

    if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes("placeholder.supabase.co")) {
      return NextResponse.json(
        { error: { code: "CONFIG_ERROR", message: "Supabase environment variables are not configured." } },
        { status: 500 }
      );
    }

    let body: { access_token?: unknown } | null = null;
    try {
      body = (await request.json()) as { access_token?: unknown };
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid JSON payload." } },
        { status: 400 }
      );
    }

    const accessToken = typeof body?.access_token === "string" ? body.access_token.trim() : "";
    if (!accessToken) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Missing access token." } },
        { status: 400 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error || !data.user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: error?.message || "Invalid or expired session token." } },
        { status: 401 }
      );
    }

    const isSecure =
      request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://");
    const isCrossSite =
      request.headers.get("sec-fetch-site") === "cross-site" ||
      request.headers.get("sec-fetch-dest") === "iframe";

    // Keep only the compact access token in a single cookie (~1 KB) so reverse proxies never return 502.
    const response = NextResponse.json({
      data: { userId: data.user.id },
    });

    response.cookies.set(FALLBACK_COOKIE, accessToken, {
      path: "/",
      httpOnly: true,
      secure: isSecure,
      sameSite: isSecure && isCrossSite ? "none" : "lax",
      maxAge: 60 * 60,
    });

    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error while saving session.";
    return NextResponse.json({ error: { code: "SERVER_ERROR", message } }, { status: 500 });
  }
}
