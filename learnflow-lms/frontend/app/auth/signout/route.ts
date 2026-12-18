import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// POST /auth/signout
// Ends the user's session, clears the fallback access-token cookie, and redirects to login.
export async function POST(request: NextRequest) {
  const supabase = createClient();
  await supabase.auth.signOut();

  const isSecure =
    request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://");
  const isCrossSite =
    request.headers.get("sec-fetch-site") === "cross-site" ||
    request.headers.get("sec-fetch-dest") === "iframe";

  const response = NextResponse.redirect(new URL("/login", request.url), { status: 302 });
  response.cookies.set("lf_access_token", "", {
    path: "/",
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure && isCrossSite ? "none" : "lax",
    maxAge: 0,
  });

  return response;
}
