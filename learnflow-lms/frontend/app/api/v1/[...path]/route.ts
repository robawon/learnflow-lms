import { NextRequest, NextResponse } from "next/server";
import { getServerAccessToken } from "@/lib/api/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Resolves the Express backend base URL (server-only).
function getBackendBaseUrl(): string {
  const configured = process.env.BACKEND_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  return "http://127.0.0.1:4000";
}

// Proxies same-origin /api/v1/* browser requests to the Express backend,
// automatically attaching the HttpOnly lf_access_token cookie as a Bearer header
// when the browser Supabase client has no readable session (e.g. inside iframes).
async function proxyRequest(
  request: NextRequest,
  context: { params: { path: string[] } }
) {
  const segments = context.params.path ?? [];
  if (segments.some((seg) => seg === ".." || seg === "." || seg.includes("\\"))) {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid API path." } },
      { status: 400 }
    );
  }

  const encodedPath = segments.map((seg) => encodeURIComponent(seg)).join("/");
  const targetUrl = `${getBackendBaseUrl()}/api/v1/${encodedPath}${request.nextUrl.search}`;

  const forwardHeaders = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) {
    forwardHeaders.set("content-type", contentType);
  }
  const accept = request.headers.get("accept");
  if (accept) {
    forwardHeaders.set("accept", accept);
  }
  const origin = request.headers.get("origin");
  if (origin) {
    forwardHeaders.set("origin", origin);
  }

  // Prefer an explicit Authorization header from the caller; otherwise read the HttpOnly session cookie.
  const incomingAuth = request.headers.get("authorization");
  if (incomingAuth && incomingAuth.trim().length > 0) {
    forwardHeaders.set("authorization", incomingAuth);
  } else {
    const cookieToken = request.cookies.get("lf_access_token")?.value ?? (await getServerAccessToken());
    if (cookieToken) {
      forwardHeaders.set("authorization", `Bearer ${cookieToken}`);
    }
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let backendRes: Response;
  try {
    backendRes = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body: body && body.byteLength > 0 ? body : undefined,
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return NextResponse.json(
      { error: { code: "BAD_GATEWAY", message: "Cannot reach the backend API." } },
      { status: 502 }
    );
  }

  const responseHeaders = new Headers();
  const resContentType = backendRes.headers.get("content-type");
  if (resContentType) {
    responseHeaders.set("content-type", resContentType);
  }
  const cacheControl = backendRes.headers.get("cache-control");
  if (cacheControl) {
    responseHeaders.set("cache-control", cacheControl);
  }

  if (backendRes.status === 204 || backendRes.status === 304) {
    return new NextResponse(null, { status: backendRes.status, headers: responseHeaders });
  }

  const responseBody = await backendRes.arrayBuffer();
  return new NextResponse(responseBody, {
    status: backendRes.status,
    headers: responseHeaders,
  });
}

export async function GET(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

export async function POST(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

export async function PUT(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

export async function PATCH(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

export async function DELETE(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

export async function OPTIONS(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}
