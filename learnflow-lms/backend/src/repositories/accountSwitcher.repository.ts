import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountStatus, UserRole } from "../types/models";

export interface LinkedAccountRow {
  id: string;
  linked_user_id: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  status: AccountStatus;
  avatar_url: string | null;
  last_verified_at: string;
  created_at: string;
}

export class AccountSwitcherRepository {
  // Lists live linked account rows scoped to auth.uid() via SECURITY DEFINER RPC.
  async listMyLinkedAccounts(supabase: SupabaseClient) {
    return supabase.rpc("list_my_linked_accounts");
  }

  // Fetches one live linked account row scoped to auth.uid() via SECURITY DEFINER RPC.
  async getMyLinkedAccount(supabase: SupabaseClient, linkedUserId: string) {
    return supabase.rpc("get_my_linked_account", { p_linked_user_id: linkedUserId });
  }

  // Checks whether a specific owner->target link already exists.
  async findLink(supabase: SupabaseClient, ownerUserId: string, linkedUserId: string) {
    return supabase
      .from("linked_accounts")
      .select("id, owner_user_id, linked_user_id, last_verified_at, created_at")
      .eq("owner_user_id", ownerUserId)
      .eq("linked_user_id", linkedUserId)
      .maybeSingle();
  }

  // Inserts a verified link row owned by the authenticated caller.
  async createLink(supabase: SupabaseClient, ownerUserId: string, linkedUserId: string) {
    return supabase
      .from("linked_accounts")
      .insert({
        owner_user_id: ownerUserId,
        linked_user_id: linkedUserId,
      })
      .select("id, owner_user_id, linked_user_id, last_verified_at, created_at")
      .single();
  }

  // Updates last_verified_at after a successful password re-verification.
  async touchLastVerified(supabase: SupabaseClient, ownerUserId: string, linkedUserId: string) {
    return supabase
      .from("linked_accounts")
      .update({ last_verified_at: new Date().toISOString() })
      .eq("owner_user_id", ownerUserId)
      .eq("linked_user_id", linkedUserId);
  }

  // Removes a link owned by the authenticated caller.
  async deleteLink(supabase: SupabaseClient, ownerUserId: string, linkedUserId: string) {
    return supabase
      .from("linked_accounts")
      .delete()
      .eq("owner_user_id", ownerUserId)
      .eq("linked_user_id", linkedUserId);
  }

  // Appends an immutable audit entry for link, unlink, or switch actions (never stores credentials).
  async recordAudit(
    supabase: SupabaseClient,
    entry: {
      actor_user_id: string;
      target_user_id?: string | null;
      action: "link" | "unlink" | "switch";
      outcome: "success" | "denied" | "failed";
      detail?: string | null;
    }
  ) {
    return supabase.from("account_switch_audit").insert({
      actor_user_id: entry.actor_user_id,
      target_user_id: entry.target_user_id ?? null,
      action: entry.action,
      outcome: entry.outcome,
      detail: entry.detail ?? null,
    });
  }
}

export const accountSwitcherRepository = new AccountSwitcherRepository();
