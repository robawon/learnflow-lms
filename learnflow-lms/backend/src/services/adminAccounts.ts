import crypto from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env";
import type { UserRole } from "../types/models";
import { AppError } from "../utils/errors";

// =====================================================================
//  ISOLATED PRIVILEGED MODULE — THE ONLY FILE USING SUPABASE_SERVICE_ROLE_KEY.
//  Never import SUPABASE_SERVICE_ROLE_KEY anywhere else in the codebase.
//  Never return, log, or persist plaintext passwords in any database table.
// =====================================================================

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%&*-_";
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

export interface ProvisionedAccountResult {
  user_id: string;
  user_code: string;
  login_email: string;
  full_name: string;
  role: Exclude<UserRole, "admin"> | "admin";
  contact_email: string | null;
  study_year: string | null;
  section: string | null;
  temp_password: string;
}

export interface ProvisionInput {
  full_name: string;
  role: UserRole;
  department_id: string | null;
  contact_email?: string | null;
  study_year?: string | null;
  section?: string | null;
  created_by: string;
}

export interface ResolvedLoginAccount {
  id: string;
  auth_email: string;
  status: string;
  role: UserRole;
  must_change_password: boolean;
}

let cachedServiceClient: SupabaseClient | null = null;

// Returns whether server-side privileged provisioning is configured.
export function isAdminProvisioningConfigured(): boolean {
  return Boolean(env.SUPABASE_SERVICE_ROLE_KEY);
}

// Lazily initializes the single isolated service_role Supabase client.
function getServiceClient(): SupabaseClient {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError(
      503,
      "SERVICE_ROLE_NOT_CONFIGURED",
      "Account provisioning is not configured yet. Add SUPABASE_SERVICE_ROLE_KEY to the backend environment variables."
    );
  }
  if (!cachedServiceClient) {
    cachedServiceClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedServiceClient;
}

// Generates a CSPRNG temporary password of at least 12 characters using unambiguous symbols.
export function generateTempPassword(length = 12): string {
  const safeLength = Math.max(12, Math.min(32, length));
  const chars: string[] = [
    UPPER[crypto.randomInt(UPPER.length)],
    LOWER[crypto.randomInt(LOWER.length)],
    DIGITS[crypto.randomInt(DIGITS.length)],
    SYMBOLS[crypto.randomInt(SYMBOLS.length)],
  ];
  while (chars.length < safeLength) {
    chars.push(ALL_CHARS[crypto.randomInt(ALL_CHARS.length)]);
  }
  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

// Converts an institutional user_code into a deterministic synthetic login email.
export function buildSyntheticEmail(userCode: string, domain = "learnflow.local"): string {
  const slug = userCode
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug}@${domain.trim().toLowerCase()}`;
}

// Hashes identifier + IP for lockout storage without persisting raw user identifiers.
function lockoutKey(identifier: string, ip: string): string {
  const normalized = `${identifier.trim().toLowerCase()}|${ip.trim()}`;
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

// Reads the configured synthetic email domain from platform_settings (fallback: learnflow.local).
async function getEmailDomain(serviceClient: SupabaseClient): Promise<string> {
  const { data } = await serviceClient
    .from("platform_settings")
    .select("value")
    .eq("key", "id_patterns")
    .maybeSingle();

  const raw = (data?.value as { email_domain?: string } | null)?.email_domain;
  if (typeof raw === "string" && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return "learnflow.local";
}

// Resolves a user ID code, institutional email, or contact email to the Auth email for server-side sign-in.
export async function resolveAccountForLogin(identifier: string): Promise<ResolvedLoginAccount | null> {
  const serviceClient = getServiceClient();
  const clean = identifier.trim();
  if (!clean) return null;

  const isEmail = clean.includes("@");
  const selectCols = "id, email, status, role, must_change_password";

  if (isEmail) {
    const lower = clean.toLowerCase();
    const byEmail = await serviceClient
      .from("profiles")
      .select(selectCols)
      .ilike("email", lower)
      .maybeSingle();
    if (byEmail.data?.email) {
      return {
        id: byEmail.data.id,
        auth_email: byEmail.data.email,
        status: byEmail.data.status,
        role: byEmail.data.role as UserRole,
        must_change_password: Boolean(byEmail.data.must_change_password),
      };
    }

    const byContact = await serviceClient
      .from("profiles")
      .select(selectCols)
      .ilike("contact_email", lower)
      .maybeSingle();
    if (byContact.data?.email) {
      return {
        id: byContact.data.id,
        auth_email: byContact.data.email,
        status: byContact.data.status,
        role: byContact.data.role as UserRole,
        must_change_password: Boolean(byContact.data.must_change_password),
      };
    }
    return null;
  }

  // Lookup by institutional user_code (case-insensitive exact match).
  const byCode = await serviceClient
    .from("profiles")
    .select(selectCols)
    .ilike("user_code", clean)
    .maybeSingle();

  if (byCode.data?.email) {
    return {
      id: byCode.data.id,
      auth_email: byCode.data.email,
      status: byCode.data.status,
      role: byCode.data.role as UserRole,
      must_change_password: Boolean(byCode.data.must_change_password),
    };
  }
  return null;
}

// Checks whether an identifier+IP pair is currently locked out.
export async function checkLoginLockout(identifier: string, ip: string): Promise<number> {
  if (!isAdminProvisioningConfigured()) return 0;
  try {
    const serviceClient = getServiceClient();
    const key = lockoutKey(identifier, ip);
    const { data } = await serviceClient
      .from("login_attempts")
      .select("locked_until")
      .eq("identifier_key", key)
      .maybeSingle();

    if (!data?.locked_until) return 0;
    const msLeft = new Date(data.locked_until).getTime() - Date.now();
    return msLeft > 0 ? Math.ceil(msLeft / 1000) : 0;
  } catch {
    return 0;
  }
}

// Records a failed login attempt and applies progressive backoff after 5 failures.
export async function recordLoginFailure(identifier: string, ip: string): Promise<void> {
  if (!isAdminProvisioningConfigured()) return;
  try {
    const serviceClient = getServiceClient();
    const key = lockoutKey(identifier, ip);
    const { data } = await serviceClient
      .from("login_attempts")
      .select("failed_count")
      .eq("identifier_key", key)
      .maybeSingle();

    const nextCount = Number(data?.failed_count ?? 0) + 1;
    let lockedUntil: string | null = null;
    if (nextCount >= 12) {
      lockedUntil = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    } else if (nextCount >= 9) {
      lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    } else if (nextCount >= 7) {
      lockedUntil = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    } else if (nextCount >= 5) {
      lockedUntil = new Date(Date.now() + 60 * 1000).toISOString();
    }

    await serviceClient.from("login_attempts").upsert({
      identifier_key: key,
      failed_count: nextCount,
      locked_until: lockedUntil,
      last_attempt_at: new Date().toISOString(),
    });
  } catch {
    // Non-fatal if migration 20 has not run yet.
  }
}

// Clears failed login counter on successful authentication.
export async function clearLoginFailures(identifier: string, ip: string): Promise<void> {
  if (!isAdminProvisioningConfigured()) return;
  try {
    const serviceClient = getServiceClient();
    const key = lockoutKey(identifier, ip);
    await serviceClient.from("login_attempts").delete().eq("identifier_key", key);
  } catch {
    // Non-fatal.
  }
}

// Checks if an account already exists with the given contact email (idempotency guard).
export async function findExistingByContactEmail(
  contactEmail: string
): Promise<{ id: string; user_code: string | null } | null> {
  const serviceClient = getServiceClient();
  const lower = contactEmail.trim().toLowerCase();
  const { data } = await serviceClient
    .from("profiles")
    .select("id, user_code")
    .or(`contact_email.ilike.${lower},email.ilike.${lower}`)
    .maybeSingle();

  if (!data?.id) return null;
  return { id: data.id, user_code: data.user_code ?? null };
}

// Creates a single institutional Auth user + profile via atomic next_user_code().
// Returns the CSPRNG temporary password once in memory; it is never stored in DB.
export async function provisionAccount(input: ProvisionInput): Promise<ProvisionedAccountResult> {
  const serviceClient = getServiceClient();
  const contactEmail = input.contact_email?.trim().toLowerCase() || null;

  const year = new Date().getUTCFullYear();
  const codeRes = await serviceClient.rpc("next_user_code", {
    p_role: input.role,
    p_year: year,
  });

  if (codeRes.error || typeof codeRes.data !== "string" || !codeRes.data.trim()) {
    throw new AppError(
      500,
      "USER_CODE_GENERATION_FAILED",
      codeRes.error?.message || "Could not generate institutional user ID. Ensure supabase/17_...sql has been run."
    );
  }

  const userCode = codeRes.data.trim();
  const domain = await getEmailDomain(serviceClient);
  const loginEmail = buildSyntheticEmail(userCode, domain);
  const tempPassword = generateTempPassword(12);

  const createRes = await serviceClient.auth.admin.createUser({
    email: loginEmail,
    password: tempPassword,
    email_confirm: true,
    app_metadata: {
      provisioned_by_admin: true,
      role: input.role,
      department_id: input.department_id,
      user_code: userCode,
      contact_email: contactEmail,
      must_change_password: true,
      created_by: input.created_by,
    },
    user_metadata: {
      full_name: input.full_name.trim(),
      study_year: input.study_year?.trim() || null,
      section: input.section?.trim() || null,
    },
  });

  if (createRes.error || !createRes.data.user) {
    throw new AppError(
      400,
      "ACCOUNT_PROVISION_FAILED",
      createRes.error?.message || "Could not create auth account."
    );
  }

  const userId = createRes.data.user.id;

  // Ensure profile row contains exact institutional fields even if trigger ran with defaults.
  await serviceClient.from("profiles").upsert({
    id: userId,
    full_name: input.full_name.trim(),
    email: loginEmail,
    contact_email: contactEmail,
    user_code: userCode,
    role: input.role,
    status: "active",
    department_id: input.department_id,
    study_year: input.study_year?.trim() || null,
    must_change_password: true,
    created_by: input.created_by,
  });

  // Record audit event without password.
  await serviceClient
    .from("audit_log")
    .insert({
      actor_id: input.created_by,
      action: "account.provisioned",
      entity_type: "profile",
      entity_id: userId,
      metadata: {
        user_code: userCode,
        role: input.role,
        department_id: input.department_id,
      },
    })
    .then(() => undefined, () => undefined);

  return {
    user_id: userId,
    user_code: userCode,
    login_email: loginEmail,
    full_name: input.full_name.trim(),
    role: input.role,
    contact_email: contactEmail,
    study_year: input.study_year?.trim() || null,
    section: input.section?.trim() || null,
    temp_password: tempPassword,
  };
}

// Revokes all active sessions/refresh tokens for a user (called on suspend or password reset).
export async function revokeUserSessions(targetUserId: string): Promise<boolean> {
  if (!isAdminProvisioningConfigured()) return false;
  try {
    const serviceClient = getServiceClient();
    const res = await serviceClient.auth.admin.signOut(targetUserId, "global");
    return !res.error;
  } catch {
    return false;
  }
}

// Resets a user's password to a new CSPRNG temporary password, flags must_change_password, and revokes sessions.
export async function resetAccountPassword(
  adminId: string,
  targetUserId: string
): Promise<{
  user_id: string;
  user_code: string | null;
  login_email: string | null;
  full_name: string;
  temp_password: string;
  sessions_revoked: boolean;
}> {
  const serviceClient = getServiceClient();

  const { data: profile, error: pErr } = await serviceClient
    .from("profiles")
    .select("id, full_name, email, user_code")
    .eq("id", targetUserId)
    .single();

  if (pErr || !profile) {
    throw new AppError(404, "NOT_FOUND", "User profile not found.");
  }

  const tempPassword = generateTempPassword(12);
  const updateRes = await serviceClient.auth.admin.updateUserById(targetUserId, {
    password: tempPassword,
  });

  if (updateRes.error) {
    throw new AppError(400, "PASSWORD_RESET_FAILED", updateRes.error.message);
  }

  await serviceClient
    .from("profiles")
    .update({ must_change_password: true })
    .eq("id", targetUserId);

  const sessionsRevoked = await revokeUserSessions(targetUserId);

  await serviceClient
    .from("audit_log")
    .insert({
      actor_id: adminId,
      action: "account.password_reset",
      entity_type: "profile",
      entity_id: targetUserId,
      metadata: {
        user_code: profile.user_code,
        sessions_revoked: sessionsRevoked,
      },
    })
    .then(() => undefined, () => undefined);

  return {
    user_id: targetUserId,
    user_code: profile.user_code ?? null,
    login_email: profile.email ?? null,
    full_name: profile.full_name,
    temp_password: tempPassword,
    sessions_revoked: sessionsRevoked,
  };
}
