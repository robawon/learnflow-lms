export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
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

// Waits for a given number of milliseconds.
function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Typed fetch helper with 15s timeout and 1 automatic retry (~800ms) on network errors or 502/503/504.
export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const url = `${getApiBase()}${path}`;
  const fullDisplayUrl =
    typeof window !== "undefined" ? `${window.location.origin}${url}` : url;

  const attemptFetch = async (): Promise<Response> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      return await fetch(url, {
        ...rest,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(headers ?? {}),
        },
      });
    } finally {
      clearTimeout(timeoutId);
    }
  };

  let res: Response;
  try {
    res = await attemptFetch();
    if ([502, 503, 504].includes(res.status)) {
      await sleep(800);
      res = await attemptFetch();
    }
  } catch {
    // One automatic retry after 800ms on transient network/timeout error
    try {
      await sleep(800);
      res = await attemptFetch();
    } catch {
      throw new Error(`Cannot reach the API|${fullDisplayUrl}`);
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  if (res.status === 404) {
    throw new Error(`The API address is not configured or endpoint not found|${fullDisplayUrl}`);
  }

  let json: ({ data?: T } & ApiErrorPayload) | null = null;
  try {
    json = (await res.json()) as { data?: T } & ApiErrorPayload;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error(`Please log in again|${fullDisplayUrl}`);
    }
    if (res.status === 403) {
      throw new Error(`You do not have access|${fullDisplayUrl}`);
    }
    if (res.status >= 500) {
      throw new Error(`Server error, retrying|${fullDisplayUrl}`);
    }
    throw new Error(`${json?.error?.message || `API request failed (${res.status})`}|${fullDisplayUrl}`);
  }

  return (json?.data ?? json) as T;
}
