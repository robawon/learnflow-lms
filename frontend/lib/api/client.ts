const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1";

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

// Typed fetch helper that sends requests to the Express backend with an optional Supabase Bearer token.
export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers ?? {}),
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const json = (await res.json()) as { data?: T } & ApiErrorPayload;
  if (!res.ok) {
    throw new Error(json.error?.message || `API request failed (${res.status})`);
  }

  return (json.data ?? json) as T;
}
