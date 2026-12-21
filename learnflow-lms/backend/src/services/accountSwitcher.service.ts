import type { SupabaseClient } from "@supabase/supabase-js";
import { createUserSupabaseClient } from "../middleware/auth";
import {
  accountSwitcherRepository,
  type LinkedAccountRow,
} from "../repositories/accountSwitcher.repository";
import { profileRepository } from "../repositories/profile.repository";
import type { Profile } from "../types/models";
import { AppError, badRequest, conflict, forbidden, mapSupabaseError, notFound } from "../utils/errors";

const GENERIC_CREDENTIAL_ERROR = "Invalid email or password.";

export class AccountSwitcherService {
  // Detects when supabase/10_account_switcher.sql has not been executed yet.
  private isSchemaMissing(error: { code?: string; message?: string } | null | undefined): boolean {
    if (!error) return false;
    if (error.code === "42P01" || error.code === "PGRST205" || error.code === "PGRST202") {
      return true;
    }
    const msg = (error.message ?? "").toLowerCase();
    return (
      msg.includes("linked_accounts") ||
      msg.includes("list_my_linked_accounts") ||
      msg.includes("get_my_linked_account")
    ) && (msg.includes("does not exist") || msg.includes("could not find"));
  }

  // Returns a structured 503 error explaining that the switcher SQL migration is required.
  private schemaMissingError() {
    return new AppError(
      503,
      "SWITCHER_SCHEMA_MISSING",
      "Account Switcher database setup is not complete yet. Run supabase/10_account_switcher.sql in Supabase SQL Editor."
    );
  }

  // Safely records an audit event without ever failing the primary error response.
  private async safeAudit(
    supabase: SupabaseClient,
    entry: {
      actor_user_id: string;
      target_user_id?: string | null;
      action: "link" | "unlink" | "switch";
      outcome: "success" | "denied" | "failed";
      detail?: string | null;
    }
  ) {
    try {
      await accountSwitcherRepository.recordAudit(supabase, entry);
    } catch {
      // Best-effort audit write; never disclose internal errors or credentials.
    }
  }

  // Lists live profile metadata for the caller's linked accounts along with storage mode metadata.
  // Returns local_fallback instead of throwing 503 when supabase/10_account_switcher.sql has not been run yet.
  async listLinkedAccountsWithMeta(supabase: SupabaseClient): Promise<{
    data: LinkedAccountRow[];
    storage: "database" | "local_fallback";
  }> {
    const { data, error } = await accountSwitcherRepository.listMyLinkedAccounts(supabase);
    if (error) {
      if (this.isSchemaMissing(error)) {
        return { data: [], storage: "local_fallback" };
      }
      throw mapSupabaseError(error, "Could not load linked accounts");
    }
    return {
      data: (data as LinkedAccountRow[] | null) ?? [],
      storage: "database",
    };
  }

  // Lists live profile metadata for the caller's linked accounts (filtered by RLS + RPC).
  async listLinkedAccounts(supabase: SupabaseClient): Promise<LinkedAccountRow[]> {
    const { data } = await this.listLinkedAccountsWithMeta(supabase);
    return data;
  }

  // Verifies an existing account's email/password with Supabase Auth and links it to the caller without storing secrets.
  async linkAccount(
    callerSupabase: SupabaseClient,
    callerProfile: Profile,
    payload: { email: string; password: string }
  ): Promise<LinkedAccountRow> {
    const normalizedEmail = payload.email.trim().toLowerCase();

    // Prevent linking the caller's own active email.
    if (callerProfile.email && callerProfile.email.toLowerCase() === normalizedEmail) {
      throw badRequest("You are already signed in to this account.");
    }

    // Verify credentials against a non-persisting anon Supabase Auth client.
    const verifyClient = createUserSupabaseClient();
    const { data: authData, error: authError } = await verifyClient.auth.signInWithPassword({
      email: normalizedEmail,
      password: payload.password,
    });

    if (authError || !authData.user || !authData.session) {
      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        action: "link",
        outcome: "failed",
        detail: "Credential verification failed",
      });
      throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_CREDENTIAL_ERROR);
    }

    const targetUserId = authData.user.id;
    const targetClient = createUserSupabaseClient(authData.session.access_token);

    try {
      if (targetUserId === callerProfile.id) {
        throw badRequest("You are already signed in to this account.");
      }

      const targetProfile = await profileRepository.findById(targetClient, targetUserId);
      if (!targetProfile) {
        await this.safeAudit(callerSupabase, {
          actor_user_id: callerProfile.id,
          target_user_id: targetUserId,
          action: "link",
          outcome: "denied",
          detail: "Target profile missing",
        });
        throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_CREDENTIAL_ERROR);
      }

      // Only active accounts may be linked.
      if (targetProfile.status !== "active") {
        await this.safeAudit(callerSupabase, {
          actor_user_id: callerProfile.id,
          target_user_id: targetUserId,
          action: "link",
          outcome: "denied",
          detail: `Target status is ${targetProfile.status}`,
        });
        throw forbidden("Only active, verified accounts can be linked.");
      }

      // Non-admin accounts cannot link administrator accounts (prevents lateral privilege escalation).
      if (callerProfile.role !== "admin" && targetProfile.role === "admin") {
        await this.safeAudit(callerSupabase, {
          actor_user_id: callerProfile.id,
          target_user_id: targetUserId,
          action: "link",
          outcome: "denied",
          detail: "Non-admin cannot link admin account",
        });
        throw forbidden("You are not authorized to link an administrator account.");
      }

      const existing = await accountSwitcherRepository.findLink(
        callerSupabase,
        callerProfile.id,
        targetUserId
      );
      if (existing.error) {
        if (this.isSchemaMissing(existing.error)) {
          throw this.schemaMissingError();
        }
        throw mapSupabaseError(existing.error, "Could not verify existing links");
      }
      if (existing.data) {
        throw conflict("This account is already linked.");
      }

      const created = await accountSwitcherRepository.createLink(
        callerSupabase,
        callerProfile.id,
        targetUserId
      );
      if (created.error || !created.data) {
        if (this.isSchemaMissing(created.error)) {
          throw this.schemaMissingError();
        }
        throw mapSupabaseError(created.error, "Could not link account");
      }

      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        target_user_id: targetUserId,
        action: "link",
        outcome: "success",
        detail: `Linked role:${targetProfile.role}`,
      });

      return {
        id: created.data.id,
        linked_user_id: targetProfile.id,
        full_name: targetProfile.full_name,
        email: targetProfile.email,
        role: targetProfile.role,
        status: targetProfile.status,
        avatar_url: targetProfile.avatar_url,
        last_verified_at: created.data.last_verified_at,
        created_at: created.data.created_at,
      };
    } finally {
      // Immediately clear the temporary server-side verification session.
      await verifyClient.auth.signOut({ scope: "local" }).catch(() => null);
    }
  }

  // Removes a linked account belonging to the caller and logs the unlink event.
  async unlinkAccount(
    callerSupabase: SupabaseClient,
    callerProfile: Profile,
    linkedUserId: string
  ): Promise<void> {
    const existing = await accountSwitcherRepository.findLink(
      callerSupabase,
      callerProfile.id,
      linkedUserId
    );
    if (existing.error) {
      if (this.isSchemaMissing(existing.error)) {
        throw this.schemaMissingError();
      }
      throw mapSupabaseError(existing.error, "Could not check linked account");
    }
    if (!existing.data) {
      throw notFound("Linked account not found.");
    }

    const { error } = await accountSwitcherRepository.deleteLink(
      callerSupabase,
      callerProfile.id,
      linkedUserId
    );
    if (error) {
      throw mapSupabaseError(error, "Could not remove linked account");
    }

    await this.safeAudit(callerSupabase, {
      actor_user_id: callerProfile.id,
      target_user_id: linkedUserId,
      action: "unlink",
      outcome: "success",
      detail: "Removed link",
    });
  }

  // Switches into a verified linked account by re-verifying its current password against Supabase Auth.
  async switchAccount(
    callerSupabase: SupabaseClient,
    callerProfile: Profile,
    payload: { linkedUserId: string; password: string }
  ) {
    const linkRes = await accountSwitcherRepository.getMyLinkedAccount(
      callerSupabase,
      payload.linkedUserId
    );
    if (linkRes.error) {
      if (this.isSchemaMissing(linkRes.error)) {
        throw this.schemaMissingError();
      }
      throw mapSupabaseError(linkRes.error, "Could not load linked account");
    }

    const rows = (linkRes.data as LinkedAccountRow[] | null) ?? [];
    const target = rows[0];
    if (!target || !target.email) {
      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        target_user_id: payload.linkedUserId,
        action: "switch",
        outcome: "denied",
        detail: "Link not found or unauthorized",
      });
      throw forbidden("This account is not linked or cannot be accessed.");
    }

    if (target.status !== "active") {
      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        target_user_id: target.linked_user_id,
        action: "switch",
        outcome: "denied",
        detail: `Target status is ${target.status}`,
      });
      throw forbidden("This account is no longer active and cannot be switched into.");
    }

    if (callerProfile.role !== "admin" && target.role === "admin") {
      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        target_user_id: target.linked_user_id,
        action: "switch",
        outcome: "denied",
        detail: "Non-admin cannot switch to admin",
      });
      throw forbidden("You are not authorized to switch into this account.");
    }

    // Re-verify live password so password resets immediately invalidate switching without stored secrets.
    const verifyClient = createUserSupabaseClient();
    const { data: authData, error: authError } = await verifyClient.auth.signInWithPassword({
      email: target.email,
      password: payload.password,
    });

    if (authError || !authData.user || !authData.session) {
      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        target_user_id: target.linked_user_id,
        action: "switch",
        outcome: "failed",
        detail: "Password re-verification failed",
      });
      throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_CREDENTIAL_ERROR);
    }

    // Guard against email reassignment mismatch between Auth and profile.
    if (authData.user.id !== target.linked_user_id) {
      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        target_user_id: target.linked_user_id,
        action: "switch",
        outcome: "denied",
        detail: "Verified user ID mismatch",
      });
      throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_CREDENTIAL_ERROR);
    }

    try {
      await accountSwitcherRepository.touchLastVerified(
        callerSupabase,
        callerProfile.id,
        target.linked_user_id
      );
    } catch {
      // Non-blocking timestamp update.
    }

    await this.safeAudit(callerSupabase, {
      actor_user_id: callerProfile.id,
      target_user_id: target.linked_user_id,
      action: "switch",
      outcome: "success",
      detail: `Switched to role:${target.role}`,
    });

    await verifyClient.auth.signOut({ scope: "local" }).catch(() => null);

    return {
      user: {
        id: target.linked_user_id,
        email: target.email,
        full_name: target.full_name,
        role: target.role,
        status: target.status,
      },
      session: {
        access_token: authData.session.access_token,
        refresh_token: authData.session.refresh_token,
      },
    };
  }

  // Verifies target credentials live against Supabase Auth and returns a fresh session + safe profile metadata.
  // Works even before supabase/10_account_switcher.sql is installed; never stores passwords or tokens.
  async directSwitchAccount(
    callerSupabase: SupabaseClient,
    callerProfile: Profile,
    payload: { email: string; password: string }
  ) {
    const normalizedEmail = payload.email.trim().toLowerCase();

    if (callerProfile.email && callerProfile.email.toLowerCase() === normalizedEmail) {
      throw badRequest("You are already signed in to this account.");
    }

    const verifyClient = createUserSupabaseClient();
    const { data: authData, error: authError } = await verifyClient.auth.signInWithPassword({
      email: normalizedEmail,
      password: payload.password,
    });

    if (authError || !authData.user || !authData.session) {
      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        action: "switch",
        outcome: "failed",
        detail: "Direct credential verification failed",
      });
      throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_CREDENTIAL_ERROR);
    }

    const targetUserId = authData.user.id;
    const targetClient = createUserSupabaseClient(authData.session.access_token);

    try {
      if (targetUserId === callerProfile.id) {
        throw badRequest("You are already signed in to this account.");
      }

      if (authData.user.email && authData.user.email.toLowerCase() !== normalizedEmail) {
        await this.safeAudit(callerSupabase, {
          actor_user_id: callerProfile.id,
          target_user_id: targetUserId,
          action: "switch",
          outcome: "denied",
          detail: "Verified email mismatch",
        });
        throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_CREDENTIAL_ERROR);
      }

      const targetProfile = await profileRepository.findById(targetClient, targetUserId);
      if (!targetProfile) {
        await this.safeAudit(callerSupabase, {
          actor_user_id: callerProfile.id,
          target_user_id: targetUserId,
          action: "switch",
          outcome: "denied",
          detail: "Target profile missing",
        });
        throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_CREDENTIAL_ERROR);
      }

      if (targetProfile.status !== "active") {
        await this.safeAudit(callerSupabase, {
          actor_user_id: callerProfile.id,
          target_user_id: targetUserId,
          action: "switch",
          outcome: "denied",
          detail: `Target status is ${targetProfile.status}`,
        });
        throw forbidden("Only active, verified accounts can be switched into.");
      }

      // Non-admin accounts cannot switch into administrator accounts.
      if (callerProfile.role !== "admin" && targetProfile.role === "admin") {
        await this.safeAudit(callerSupabase, {
          actor_user_id: callerProfile.id,
          target_user_id: targetUserId,
          action: "switch",
          outcome: "denied",
          detail: "Non-admin cannot switch to admin",
        });
        throw forbidden("You are not authorized to switch into an administrator account.");
      }

      // Best-effort touch when switcher DB tables happen to exist.
      try {
        await accountSwitcherRepository.touchLastVerified(callerSupabase, callerProfile.id, targetUserId);
      } catch {
        // Ignore when switcher migration has not been executed yet.
      }

      await this.safeAudit(callerSupabase, {
        actor_user_id: callerProfile.id,
        target_user_id: targetUserId,
        action: "switch",
        outcome: "success",
        detail: `Direct switch to role:${targetProfile.role}`,
      });

      return {
        user: {
          id: targetProfile.id,
          email: targetProfile.email ?? normalizedEmail,
          full_name: targetProfile.full_name,
          role: targetProfile.role,
          status: targetProfile.status,
          avatar_url: targetProfile.avatar_url ?? null,
        },
        session: {
          access_token: authData.session.access_token,
          refresh_token: authData.session.refresh_token,
        },
      };
    } finally {
      await verifyClient.auth.signOut({ scope: "local" }).catch(() => null);
    }
  }
}

export const accountSwitcherService = new AccountSwitcherService();
