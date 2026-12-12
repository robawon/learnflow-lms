export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

// Resolves the API base URL: relative /api/v1 in the browser (via Next.js rewrite proxy),
// or BACKEND_URL/api/v1 on the server (falling back to localhost only outside production).
function getApiBase(): string {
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

// Typed fetch helper that sends requests to the Express backend with an optional Supabase Bearer token.
export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const url = `${getApiBase()}${path}`;

  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers ?? {}),
      },
    });
  } catch {
    throw new Error(`Cannot reach the API at ${url}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  if (res.status === 404) {
    throw new Error(`The API address is not configured or endpoint not found (${url}). Set BACKEND_URL in Vercel and redeploy.`);
  }

  let json: ({ data?: T } & ApiErrorPayload) | null = null;
  try {
    json = (await res.json()) as { data?: T } & ApiErrorPayload;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error(`Unauthorized (${url}): ${json?.error?.message || "Please sign in again."}`);
    }
    if (res.status === 403) {
      throw new Error(`Forbidden (${url}): ${json?.error?.message || "You do not have permission."}`);
    }
    throw new Error(`${json?.error?.message || `API request failed (${res.status})`} (${url})`);
  }

  return ((json?.data ?? json) as T);
}
