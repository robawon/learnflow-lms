import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Persists a browser-authenticated Supabase session as server-verified HTTP cookies
// so middleware and Server Components immediately see the signed-in user on navigation.
export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes("placeholder.supabase.co")) {
    return NextResponse.json(
      { error: { code: "CONFIG_ERROR", message: "Supabase environment variables are not configured." } },
      { status: 500 }
    );
  }

  let body: { access_token?: unknown; refresh_token?: unknown } | null = null;
  try {
    body = (await request.json()) as { access_token?: unknown; refresh_token?: unknown };
  } catch {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid JSON payload." } },
      { status: 400 }
    );
  }

  const accessToken = typeof body?.access_token === "string" ? body.access_token.trim() : "";
  const refreshToken = typeof body?.refresh_token === "string" ? body.refresh_token.trim() : "";

  if (!accessToken || !refreshToken) {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Missing session tokens." } },
      { status: 400 }
    );
  }

  const cookiesToApply: Array<{ name: string; value: string; options?: Record<string, unknown> }> = [];
  const isSecure =
    request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://");

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookiesToApply.push({
            name,
            value,
            options: {
              ...options,
              path: "/",
              sameSite: "lax",
              secure: isSecure,
            },
          });
        });
      },
    },
  });

  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error || !data.user) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: error?.message || "Could not verify session." } },
      { status: 401 }
    );
  }

  const response = NextResponse.json({
    data: { userId: data.user.id, cookiesSet: cookiesToApply.length },
  });

  for (const cookie of cookiesToApply) {
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  }

  return response;
}
