import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import type { NextRequest, NextResponse } from "next/server";
import type { AccountStatus, Profile, Role } from "@/lib/types";

export const SAVED_ACCOUNTS_COOKIE = "lf_saved_accounts";
export const ACCESS_TOKEN_COOKIE = "lf_access_token";
const MAX_SAVED_ACCOUNTS = 6;
const COOKIE_VERSION = "v1";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const MAX_ENCRYPTED_BYTES = 3500; // Keep well below 4 KB browser/proxy cookie limits

// Internal encrypted cookie record. Never returned verbatim to the browser.
export interface StoredSavedAccount {
  id: string;
  rt: string; // Rotated Supabase refresh token
  n: string; // full_name (truncated)
  e: string | null; // email (truncated)
  c: string | null; // institutional user_code (truncated)
  r: Role;
  s: AccountStatus;
  t: number; // lastUsed epoch ms
}

// Public safe view sent to client UI (zero tokens or secrets).
export interface PublicSavedAccount {
  id: string;
  full_name: string;
  email: string | null;
  user_code: string | null;
  role: Role;
  status: AccountStatus;
  last_used_at: string;
}

const VALID_ROLES = new Set<Role>(["student", "instructor", "department_head", "admin"]);
const VALID_STATUSES = new Set<AccountStatus>(["active", "suspended", "pending", "rejected"]);

const globalForKey = globalThis as typeof globalThis & { __lfSavedAccountsKey?: Buffer };

const DEV_KEY_PATH = path.join(os.tmpdir(), ".learnflow-switcher-key");

// Returns true when the encryption key will remain consistent across serverless requests/restarts.
export function hasPersistentEncryptionKey(): boolean {
  if (process.env.ACCOUNT_SWITCHER_SECRET?.trim()) return true;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return true;
  // On serverless platforms (e.g. Vercel), /tmp is per-instance so an env var secret is required.
  return !process.env.VERCEL;
}

// Derives a 32-byte AES-256-GCM key from env var, or persists a CSPRNG key in os.tmpdir() for local/preview restarts.
function getEncryptionKey(): Buffer {
  const configured = process.env.ACCOUNT_SWITCHER_SECRET?.trim();
  if (configured) {
    return crypto.createHash("sha256").update(`lf-switcher-v1:${configured}`).digest();
  }
  const serverKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serverKey) {
    return crypto.createHash("sha256").update(`lf-switcher-srv-v1:${serverKey}`).digest();
  }
  if (!globalForKey.__lfSavedAccountsKey) {
    try {
      if (fs.existsSync(DEV_KEY_PATH)) {
        const stored = fs.readFileSync(DEV_KEY_PATH, "utf8").trim();
        const buf = Buffer.from(stored, "hex");
        if (buf.length === 32) {
          globalForKey.__lfSavedAccountsKey = buf;
          return buf;
        }
      }
      const generated = crypto.randomBytes(32);
      fs.writeFileSync(DEV_KEY_PATH, generated.toString("hex"), { mode: 0o600 });
      globalForKey.__lfSavedAccountsKey = generated;
    } catch {
      globalForKey.__lfSavedAccountsKey = crypto.randomBytes(32);
    }
  }
  return globalForKey.__lfSavedAccountsKey;
}

// Detects HTTPS behind reverse proxies (Vercel, AI Studio preview, etc.).
export function isHttpsRequest(request: NextRequest): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return forwardedProto === "https" || request.url.startsWith("https://");
}

// Validates same-origin CSRF protection for cookie-mutating routes.
// Accepts either a matching Origin header or the custom X-Requested-With: LearnFlow header.
export function verifySameOriginRequest(request: NextRequest): boolean {
  const customHeader = request.headers.get("x-requested-with");
  if (customHeader && customHeader.toLowerCase() === "learnflow") {
    return true;
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    // Allow direct same-origin server fetches or form submits where Sec-Fetch-Site says same-origin.
    const secFetchSite = request.headers.get("sec-fetch-site");
    return secFetchSite === "same-origin";
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim().toLowerCase();
    const host = request.headers.get("host")?.trim().toLowerCase();
    return Boolean((forwardedHost && originHost === forwardedHost) || (host && originHost === host));
  } catch {
    return false;
  }
}

// Sanitizes a stored entry and ensures expected types/lengths.
function sanitizeEntry(raw: unknown): StoredSavedAccount | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const id = typeof item.id === "string" ? item.id.trim() : "";
  const rt = typeof item.rt === "string" ? item.rt.trim() : "";
  if (!id || !rt || id.length > 64 || rt.length > 512) return null;

  const role = typeof item.r === "string" && VALID_ROLES.has(item.r as Role) ? (item.r as Role) : "student";
  const status =
    typeof item.s === "string" && VALID_STATUSES.has(item.s as AccountStatus)
      ? (item.s as AccountStatus)
      : "active";

  return {
    id,
    rt,
    n: (typeof item.n === "string" ? item.n.trim() : "LearnFlow User").slice(0, 60) || "LearnFlow User",
    e: typeof item.e === "string" && item.e.trim() ? item.e.trim().slice(0, 80) : null,
    c: typeof item.c === "string" && item.c.trim() ? item.c.trim().slice(0, 24) : null,
    r: role,
    s: status,
    t: typeof item.t === "number" && Number.isFinite(item.t) ? item.t : Date.now(),
  };
}

// Encrypts the list of remembered accounts into an authenticated AES-256-GCM cookie string.
function encryptAccounts(accounts: StoredSavedAccount[]): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  const trimmed = accounts
    .slice()
    .sort((a, b) => b.t - a.t)
    .slice(0, MAX_SAVED_ACCOUNTS);

  const plaintext = Buffer.from(JSON.stringify(trimmed), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload = Buffer.concat([iv, tag, encrypted]).toString("base64url");

  return `${COOKIE_VERSION}.${payload}`;
}

// Decrypts and verifies the saved accounts cookie. Returns [] on missing, corrupted, or tampered cookies.
export function readSavedAccounts(request: NextRequest): StoredSavedAccount[] {
  const raw = request.cookies.get(SAVED_ACCOUNTS_COOKIE)?.value;
  if (!raw || !raw.startsWith(`${COOKIE_VERSION}.`)) return [];

  try {
    const packed = Buffer.from(raw.slice(COOKIE_VERSION.length + 1), "base64url");
    if (packed.length < 29) return [];

    const iv = packed.subarray(0, 12);
    const tag = packed.subarray(12, 28);
    const ciphertext = packed.subarray(28);

    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");

    const parsed = JSON.parse(decrypted);
    if (!Array.isArray(parsed)) return [];

    const result: StoredSavedAccount[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      const clean = sanitizeEntry(item);
      if (clean && !seen.has(clean.id)) {
        seen.add(clean.id);
        result.push(clean);
      }
    }
    return result.sort((a, b) => b.t - a.t).slice(0, MAX_SAVED_ACCOUNTS);
  } catch {
    return [];
  }
}

// Writes the encrypted saved-accounts cookie (or clears it when empty).
export function writeSavedAccountsCookie(
  request: NextRequest,
  response: NextResponse,
  accounts: StoredSavedAccount[]
): void {
  const isSecure = isHttpsRequest(request);
  const baseOptions = {
    path: "/",
    httpOnly: true,
    secure: isSecure,
    sameSite: (isSecure ? "none" : "lax") as "none" | "lax",
    ...(isSecure ? { partitioned: true } : {}),
  };

  if (accounts.length === 0) {
    response.cookies.set(SAVED_ACCOUNTS_COOKIE, "", { ...baseOptions, maxAge: 0 });
    return;
  }

  let candidate = accounts
    .slice()
    .sort((a, b) => b.t - a.t)
    .slice(0, MAX_SAVED_ACCOUNTS);

  let value = encryptAccounts(candidate);
  while (value.length > MAX_ENCRYPTED_BYTES && candidate.length > 1) {
    candidate = candidate.slice(0, candidate.length - 1);
    value = encryptAccounts(candidate);
  }

  response.cookies.set(SAVED_ACCOUNTS_COOKIE, value, {
    ...baseOptions,
    maxAge: MAX_AGE_SECONDS,
  });
}

// Clears the compact HTTP-only access token cookie.
export function clearAccessTokenCookie(request: NextRequest, response: NextResponse): void {
  const isSecure = isHttpsRequest(request);
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", {
    path: "/",
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? "none" : "lax",
    ...(isSecure ? { partitioned: true } : {}),
    maxAge: 0,
  });
}

// Sets the compact HTTP-only access token cookie.
export function setAccessTokenCookie(
  request: NextRequest,
  response: NextResponse,
  accessToken: string
): void {
  const isSecure = isHttpsRequest(request);
  response.cookies.set(ACCESS_TOKEN_COOKIE, accessToken, {
    path: "/",
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? "none" : "lax",
    ...(isSecure ? { partitioned: true } : {}),
    maxAge: 60 * 60,
  });
}

// Clears the encrypted saved accounts cookie completely.
export function clearSavedAccountsCookie(request: NextRequest, response: NextResponse): void {
  const isSecure = isHttpsRequest(request);
  response.cookies.set(SAVED_ACCOUNTS_COOKIE, "", {
    path: "/",
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? "none" : "lax",
    ...(isSecure ? { partitioned: true } : {}),
    maxAge: 0,
  });
}

// Upserts a remembered account with a fresh rotated refresh token.
export function upsertSavedAccount(
  existing: StoredSavedAccount[],
  entry: Omit<StoredSavedAccount, "t">
): StoredSavedAccount[] {
  const clean = sanitizeEntry({ ...entry, t: Date.now() });
  if (!clean) return existing;
  return [clean, ...existing.filter((a) => a.id !== clean.id)].slice(0, MAX_SAVED_ACCOUNTS);
}

// Converts internal cookie entries to safe UI metadata (never includes refresh tokens).
export function toPublicSavedAccounts(accounts: StoredSavedAccount[]): PublicSavedAccount[] {
  return accounts
    .slice()
    .sort((a, b) => b.t - a.t)
    .map((a) => ({
      id: a.id,
      full_name: a.n,
      email: a.e,
      user_code: a.c,
      role: a.r,
      status: a.s,
      last_used_at: new Date(a.t).toISOString(),
    }));
}

// Resolves Express backend base URL for server-side route handlers.
export function getBackendBaseUrl(): string {
  return (
    process.env.BACKEND_URL?.replace(/\/+$/, "") ||
    (process.env.NODE_ENV !== "production" ? "http://localhost:4000" : "")
  );
}

// Fetches live profile metadata from the Express backend using a verified user access token.
export async function fetchBackendProfile(accessToken: string): Promise<Profile | null> {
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

// Helper returning Supabase public config for server-side auth calls.
export function getSupabasePublicConfig(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !anonKey || url.includes("placeholder.supabase.co")) return null;
  return { url, anonKey };
}
