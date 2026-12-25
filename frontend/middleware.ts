import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import type { Profile } from "@/lib/types";

// Maps each protected area of the site to the one role allowed to open it.
const AREAS: Record<string, string> = {
  "/student": "student",
  "/instructor": "instructor",
  "/department-head": "department_head",
  "/admin": "admin",
};

const STATUS_PATHS = ["/pending-approval", "/rejected", "/suspended"];

// Resolves backend API base URL for middleware profile checks.
function getBackendBaseUrl(): string {
  return (
    process.env.BACKEND_URL?.replace(/\/+$/, "") ||
    (process.env.NODE_ENV !== "production" ? "http://localhost:4000" : "")
  );
}

// Fetches the authenticated user's profile from the Express backend instead of querying Supabase DB directly.
async function fetchProfileFromBackend(accessToken: string): Promise<Profile | null> {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) return null;

  try {
    const res = await fetch(`${baseUrl}/api/v1/me`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Profile };
    return json.data ?? null;
  } catch {
    return null;
  }
}

// Runs before every page request. Enforces login, suspension gating,
// forced first-login password change, and role-area access control via Express.
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // Never block or redirect same-origin API proxy requests or auth endpoints.
  if (path.startsWith("/api/v1") || path.startsWith("/auth/")) {
    return NextResponse.next();
  }

  const { response, user: ssrUser, supabase } = await updateSession(request);
  let user = ssrUser;
  let fallbackToken: string | null = null;

  // Support the compact HTTP-only access token cookie used in iframe/proxy environments.
  if (!user && supabase) {
    const cookieToken = request.cookies.get("lf_access_token")?.value;
    if (cookieToken) {
      const { data } = await supabase.auth.getUser(cookieToken);
      if (data.user) {
        user = data.user;
        fallbackToken = cookieToken;
      }
    }
  }

  const area = Object.keys(AREAS).find((p) => path === p || path.startsWith(p + "/"));
  const isStatusPage = STATUS_PATHS.some((p) => path === p || path.startsWith(p + "/"));
  const isChangePassword = path === "/change-password";
  const isSharedProtected =
    isChangePassword ||
    path === "/dashboard" ||
    path === "/profile" ||
    path.startsWith("/profile/") ||
    path === "/notifications" ||
    path.startsWith("/notifications/");
  const needsLogin = Boolean(area || isStatusPage || isSharedProtected);

  if (needsLogin && !user) {
    const loginUrl = new URL("/login", request.url);
    const hasAuthCookie = request.cookies
      .getAll()
      .some((c) => c.name.startsWith("sb-") || c.name === "lf_access_token");
    if (hasAuthCookie) {
      loginUrl.searchParams.set(
        "error",
        "Your session could not be verified on the server. Please sign in again."
      );
    }
    return NextResponse.redirect(loginUrl);
  }

  if (needsLogin && user && supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const activeToken = session?.access_token ?? fallbackToken;
    const profile = activeToken ? await fetchProfileFromBackend(activeToken) : null;

    if (!profile) {
      return response;
    }

    if (profile.status === "suspended") {
      if (path !== "/suspended") {
        return NextResponse.redirect(new URL("/suspended", request.url));
      }
      return response;
    }

    if (profile.status === "pending") {
      const isSecure =
        request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://");
      const pendingLoginUrl = new URL("/login", request.url);
      pendingLoginUrl.searchParams.set("status", "pending");
      const redirectRes = NextResponse.redirect(pendingLoginUrl);
      redirectRes.cookies.set("lf_access_token", "", {
        path: "/",
        httpOnly: true,
        secure: isSecure,
        sameSite: isSecure ? "none" : "lax",
        ...(isSecure ? { partitioned: true } : {}),
        maxAge: 0,
      });
      return redirectRes;
    }

    if (profile.status === "rejected") {
      return NextResponse.redirect(
        new URL(
          `/login?error=${encodeURIComponent("Your account is inactive. Contact your administrator.")}`,
          request.url
        )
      );
    }

    // Force password change before allowing access to any role portal.
    if (profile.must_change_password && !isChangePassword) {
      return NextResponse.redirect(new URL("/change-password", request.url));
    }

    // Active accounts should not remain on status-gate pages.
    if (profile.status === "active" && isStatusPage) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    if (area && profile.role !== AREAS[area]) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  return response;
}

// Tells Next.js to run the middleware on every route except static files and images.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
