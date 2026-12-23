import type { PaginationMeta } from "@/lib/types";

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

// Structured API error carrying HTTP status and backend error code.
export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, ApiClientError.prototype);
  }
}

// Detects whether an API error means the authenticated user has no public.profiles row yet.
export function isProfileMissingError(err: unknown): boolean {
  if (err instanceof ApiClientError) {
    if (err.code === "PROFILE_MISSING" || err.status === 404) return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return msg.includes("user profile not found") || msg.includes("profile_missing");
}

// Resolves the API base URL: relative /api/v1 in the browser (via Next.js rewrite proxy),
// or BACKEND_URL/api/v1 on the server (falling back to localhost only outside production).
export function getApiBase(): string {
  if (typeof window !== "undefined") {
    return "/api/v1";
  }

  const backendUrl =
    process.env.BACKEND_URL?.replace(/\/+$/, "") ||
    (process.env.NODE_ENV !== "production" ? "http://localhost:4000" : "");

  if (!backendUrl) {
    throw new Error("The API address is not configured. Set BACKEND_URL in Vercel and redeploy.");
  }

  return `${backendUrl}/api/v1`;
}

// Core fetch wrapper that normalizes error handling for { error: { code, message } }.
async function rawApiFetch(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<unknown> {
  const { token, headers, ...rest } = options;
  let resolvedToken = token;
  if (resolvedToken === undefined && typeof window !== "undefined") {
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const {
        data: { session },
      } = await createClient().auth.getSession();
      resolvedToken = session?.access_token ?? null;
    } catch {
      resolvedToken = null;
    }
  }

  const url = `${getApiBase()}${path}`;

  let res: Response;
  try {
    res = await fetch(url, {
      cache: "no-store",
      credentials: "same-origin",
      ...rest,
      headers: {
        "Content-Type": "application/json",
        ...(resolvedToken ? { Authorization: `Bearer ${resolvedToken}` } : {}),
        ...(headers ?? {}),
      },
    });
  } catch {
    throw new Error(`Cannot reach the API at ${url}`);
  }

  if (res.status === 204) {
    return undefined;
  }

  let json: ({ data?: unknown; meta?: unknown } & ApiErrorPayload) | null = null;
  try {
    json = (await res.json()) as { data?: unknown; meta?: unknown } & ApiErrorPayload;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const code = json?.error?.code;
    if (res.status === 404) {
      throw new ApiClientError(404, json?.error?.message || `Resource not found (${url})`, code);
    }
    if (res.status === 401) {
      throw new ApiClientError(401, json?.error?.message || "Please sign in again.", code);
    }
    if (res.status === 403) {
      throw new ApiClientError(403, json?.error?.message || "You do not have permission.", code);
    }
    throw new ApiClientError(
      res.status,
      json?.error?.message || `API request failed (${res.status})`,
      code
    );
  }

  return json;
}

// Typed fetch helper that unwraps { data } responses from the Express backend.
export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const json = (await rawApiFetch(path, options)) as { data?: T } | undefined;
  if (json === undefined) return undefined as T;
  return (json.data !== undefined ? json.data : json) as T;
}

// Typed fetch helper that returns the full JSON envelope (for endpoints like { course, data, meta }).
export async function apiFetchRaw<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const json = await rawApiFetch(path, options);
  return json as T;
}

// Typed fetch helper for paginated list endpoints returning { data: T[], meta: M }.
export async function apiFetchPaginated<T, M = PaginationMeta>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<{ data: T[]; meta: M }> {
  const json = (await rawApiFetch(path, options)) as { data: T[]; meta: M };
  return {
    data: json?.data ?? [],
    meta: json?.meta,
  };
}

export interface SignedUploadResponse {
  bucket: string;
  path: string;
  token: string;
  signedUrl: string;
}

// Requests a server-controlled signed upload URL from /files/signed-upload and uploads the file via PUT.
export async function uploadViaSignedUrl(params: {
  bucket: "course-materials" | "submissions" | "personal-materials" | "instructor-cvs" | "avatars";
  file: File;
  courseId?: string;
  assignmentId?: string;
  token?: string | null;
}): Promise<{ bucket: string; path: string }> {
  const signed = await apiFetch<SignedUploadResponse>("/files/signed-upload", {
    method: "POST",
    token: params.token,
    body: JSON.stringify({
      bucket: params.bucket,
      fileName: params.file.name,
      courseId: params.courseId,
      assignmentId: params.assignmentId,
    }),
  });

  const putRes = await fetch(signed.signedUrl, {
    method: "PUT",
    headers: {
      "Content-Type": params.file.type || "application/octet-stream",
    },
    body: params.file,
  });

  if (!putRes.ok) {
    throw new Error(`File upload failed (${putRes.status})`);
  }

  return { bucket: signed.bucket, path: signed.path };
}
