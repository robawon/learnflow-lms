"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import StatusBadge from "@/components/ui/StatusBadge";
import { ApiClientError, apiFetch, apiFetchPaginated } from "@/lib/api/client";
import { createClient } from "@/lib/supabase/client";
import type { LinkedAccount, Role, SwitchAccountResponse } from "@/lib/types";

type SwitcherStorageMode = "database" | "local_fallback";

// Builds a per-user localStorage key for storing verified account metadata only (never passwords or tokens).
function getLocalAccountsKey(userEmail?: string | null, userName?: string): string {
  const owner = (userEmail || userName || "current").trim().toLowerCase();
  return `learnflow_linked_accounts_${owner}`;
}

// Reads safe metadata-only linked accounts from localStorage (strips any unexpected fields).
function readLocalAccounts(storageKey: string): LinkedAccount[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.linked_user_id === "string" && typeof item.email === "string")
      .map((item) => ({
        id: String(item.id || item.linked_user_id),
        linked_user_id: String(item.linked_user_id),
        full_name: String(item.full_name || "LearnFlow User"),
        email: String(item.email),
        role: item.role as Role,
        status: (item.status || "active") as LinkedAccount["status"],
        avatar_url: typeof item.avatar_url === "string" ? item.avatar_url : null,
        last_verified_at: String(item.last_verified_at || new Date().toISOString()),
        created_at: String(item.created_at || new Date().toISOString()),
      }));
  } catch {
    return [];
  }
}

// Writes safe metadata-only linked accounts to localStorage.
function writeLocalAccounts(storageKey: string, items: LinkedAccount[]) {
  if (typeof window === "undefined") return;
  try {
    const sanitized = items.map((item) => ({
      id: item.id,
      linked_user_id: item.linked_user_id,
      full_name: item.full_name,
      email: item.email,
      role: item.role,
      status: item.status,
      avatar_url: item.avatar_url ?? null,
      last_verified_at: item.last_verified_at,
      created_at: item.created_at,
    }));
    window.localStorage.setItem(storageKey, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors silently.
  }
}

// Extracts up to two uppercase initials for account avatars.
function getInitials(name: string): string {
  return (
    (name || "U")
      .split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "U"
  );
}

// Dynamic, scrollable Switch Account pop-out supporting credential-verified linking,
// live password re-verification on switch, search, unlinking, and role-safe redirects.
export default function AccountSwitcher({
  userName,
  userEmail,
  userRole,
  roleLabel,
  avatarUrl,
  compact = false,
  placement = "top",
  tone = "default",
}: {
  userName: string;
  userEmail?: string | null;
  userRole?: Role;
  roleLabel: string;
  avatarUrl?: string | null;
  compact?: boolean;
  placement?: "top" | "bottom" | "right";
  tone?: "default" | "sidebar";
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"list" | "link">("list");

  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [storageMode, setStorageMode] = useState<SwitcherStorageMode>("database");
  const [search, setSearch] = useState("");

  const [linkEmail, setLinkEmail] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [linking, setLinking] = useState(false);

  const [activeSwitchId, setActiveSwitchId] = useState<string | null>(null);
  const [switchPassword, setSwitchPassword] = useState("");
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const localKey = useMemo(() => getLocalAccountsKey(userEmail, userName), [userEmail, userName]);

  // Establishes a real Supabase session in browser + syncs HTTP-only cookie and reloads /dashboard.
  async function applySwitchedSession(result: SwitchAccountResponse) {
    const supabase = createClient();
    const { error: setErr } = await supabase.auth.setSession({
      access_token: result.session.access_token,
      refresh_token: result.session.refresh_token,
    });
    if (setErr) {
      throw new Error(setErr.message);
    }

    const cookieRes = await fetch("/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: result.session.access_token }),
    });
    if (!cookieRes.ok) {
      throw new Error("Could not sync the switched session cookie. Please try again.");
    }

    setSwitchPassword("");
    setActiveSwitchId(null);
    setOpen(false);
    window.location.assign("/dashboard");
  }

  // Loads linked accounts from the backend API, seamlessly falling back to metadata-only localStorage if DB tables are absent.
  async function loadAccounts() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetchPaginated<LinkedAccount, { storage?: SwitcherStorageMode } | undefined>(
        "/account-switcher"
      );
      if (res.meta?.storage === "local_fallback") {
        setStorageMode("local_fallback");
        setAccounts(readLocalAccounts(localKey));
      } else {
        setStorageMode("database");
        setAccounts(Array.isArray(res.data) ? res.data : []);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "SWITCHER_SCHEMA_MISSING") {
        setStorageMode("local_fallback");
        setAccounts(readLocalAccounts(localKey));
      } else {
        setError(err instanceof Error ? err.message : "Could not load linked accounts.");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    void loadAccounts();

    // Closes pop-out when clicking outside or pressing Escape.
    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.full_name.toLowerCase().includes(q) ||
        (a.email ?? "").toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q)
    );
  }, [accounts, search]);

  // Saves a verified account's non-sensitive metadata into the local fallback list.
  function saveLocalAccountMetadata(verified: LinkedAccount) {
    const existing = readLocalAccounts(localKey);
    const next = [verified, ...existing.filter((a) => a.linked_user_id !== verified.linked_user_id)];
    writeLocalAccounts(localKey, next);
    setAccounts(next);
  }

  // Verifies credentials via backend and links an existing active LearnFlow account.
  // In local_fallback mode, verifies live via /account-switcher/direct-switch and saves metadata only.
  async function handleLinkSubmit(e: React.FormEvent, switchNow = false) {
    e.preventDefault();
    if (linking) return;
    setLinking(true);
    setError(null);
    setMsg(null);
    const email = linkEmail.trim();
    const password = linkPassword;

    try {
      if (storageMode === "local_fallback" || switchNow) {
        const result = await apiFetch<SwitchAccountResponse>("/account-switcher/direct-switch", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });

        const now = new Date().toISOString();
        const metadata: LinkedAccount = {
          id: result.user.id,
          linked_user_id: result.user.id,
          full_name: result.user.full_name,
          email: result.user.email,
          role: result.user.role,
          status: result.user.status,
          avatar_url: (result.user as { avatar_url?: string | null }).avatar_url ?? null,
          last_verified_at: now,
          created_at: now,
        };

        if (storageMode === "local_fallback") {
          saveLocalAccountMetadata(metadata);
        }

        if (switchNow) {
          setLinkEmail("");
          setLinkPassword("");
          await applySwitchedSession(result);
          return;
        }

        setLinkEmail("");
        setLinkPassword("");
        setMode("list");
        setMsg(`Verified and saved ${metadata.full_name} (${metadata.role}).`);
        return;
      }

      const created = await apiFetch<LinkedAccount>("/account-switcher/link", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setAccounts((prev) => [created, ...prev.filter((a) => a.linked_user_id !== created.linked_user_id)]);
      setLinkEmail("");
      setLinkPassword("");
      setMode("list");
      setMsg(`Linked ${created.full_name} (${created.role}).`);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "SWITCHER_SCHEMA_MISSING") {
        // Retry seamlessly through live direct-switch verification if DB migration was removed/missing.
        try {
          setStorageMode("local_fallback");
          const result = await apiFetch<SwitchAccountResponse>("/account-switcher/direct-switch", {
            method: "POST",
            body: JSON.stringify({ email, password }),
          });
          const now = new Date().toISOString();
          const metadata: LinkedAccount = {
            id: result.user.id,
            linked_user_id: result.user.id,
            full_name: result.user.full_name,
            email: result.user.email,
            role: result.user.role,
            status: result.user.status,
            avatar_url: (result.user as { avatar_url?: string | null }).avatar_url ?? null,
            last_verified_at: now,
            created_at: now,
          };
          saveLocalAccountMetadata(metadata);
          setLinkEmail("");
          setLinkPassword("");
          if (switchNow) {
            await applySwitchedSession(result);
            return;
          }
          setMode("list");
          setMsg(`Verified and saved ${metadata.full_name} (${metadata.role}).`);
          return;
        } catch (fallbackErr) {
          setError(fallbackErr instanceof Error ? fallbackErr.message : "Invalid email or password.");
          return;
        }
      }
      setError(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setLinking(false);
    }
  }

  // Re-verifies target password on the server, establishes the real Supabase session, syncs cookie, and routes to /dashboard.
  async function handleSwitchConfirm(account: LinkedAccount) {
    if (switchingId || !switchPassword) return;
    setSwitchingId(account.linked_user_id);
    setError(null);
    setMsg(null);
    try {
      const result =
        storageMode === "local_fallback" && account.email
          ? await apiFetch<SwitchAccountResponse>("/account-switcher/direct-switch", {
              method: "POST",
              body: JSON.stringify({
                email: account.email,
                password: switchPassword,
              }),
            })
          : await apiFetch<SwitchAccountResponse>("/account-switcher/switch", {
              method: "POST",
              body: JSON.stringify({
                linkedUserId: account.linked_user_id,
                password: switchPassword,
              }),
            });

      await applySwitchedSession(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password.");
      setSwitchingId(null);
    }
  }

  // Removes a linked account belonging to the signed-in user.
  async function handleRemove(account: LinkedAccount) {
    if (removingId) return;
    setRemovingId(account.linked_user_id);
    setError(null);
    setMsg(null);
    try {
      if (storageMode === "local_fallback") {
        const next = accounts.filter((a) => a.linked_user_id !== account.linked_user_id);
        writeLocalAccounts(localKey, next);
        setAccounts(next);
      } else {
        await apiFetch(`/account-switcher/${account.linked_user_id}`, { method: "DELETE" });
        setAccounts((prev) => prev.filter((a) => a.linked_user_id !== account.linked_user_id));
      }
      if (activeSwitchId === account.linked_user_id) {
        setActiveSwitchId(null);
        setSwitchPassword("");
      }
      setMsg(`Removed ${account.full_name} from linked accounts.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove linked account.");
    } finally {
      setRemovingId(null);
    }
  }

  // Resets modal state cleanly when toggling between list and link views.
  function openLinkMode() {
    setMode("link");
    setError(null);
    setMsg(null);
    setActiveSwitchId(null);
    setSwitchPassword("");
  }

  const popoverPosition =
    placement === "right"
      ? "left-full bottom-0 ml-3 w-80 max-w-[calc(100vw-6rem)]"
      : placement === "top"
        ? "bottom-full left-0 mb-2 w-80 max-w-[calc(100vw-2rem)]"
        : "top-full right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)]";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setMode("list");
          setError(null);
          setMsg(null);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition ${
          tone === "sidebar"
            ? "bg-white text-primary shadow-sm ring-1 ring-white/50 hover:bg-white/95 dark:bg-surface-2 dark:text-main dark:ring-primary/40 dark:hover:border-primary/60 dark:hover:bg-surface"
            : "border border-border bg-surface text-main hover:border-primary/40 hover:bg-surface-2"
        } ${compact ? "h-10 w-10 mx-auto p-0" : "w-full justify-between px-4 py-2.5"}`}
      >
        <span className="inline-flex items-center gap-2 truncate">
          <svg
            className="h-4 w-4 shrink-0 text-primary"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
            />
          </svg>
          {!compact && <span className="truncate">Switch account</span>}
        </span>
        {!compact && (
          <svg
            className={`h-3.5 w-3.5 shrink-0 transition-transform ${
              tone === "sidebar" ? "text-primary/80 dark:text-muted" : "text-muted"
            } ${open ? (placement === "right" ? "-rotate-90" : "rotate-180") : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Switch account"
          className={`absolute z-[70] ${popoverPosition} flex max-h-[min(34rem,calc(100vh-3rem))] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl`}
        >
          {/* Current Account Header */}
          <div className="border-b border-border/70 bg-surface-2/50 p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                Active Account
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close account switcher"
                className="rounded-md p-1 text-muted hover:bg-surface hover:text-main"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="flex items-center gap-3">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={userName}
                  className="h-9 w-9 shrink-0 rounded-full object-cover border border-border"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 border border-primary/25 text-xs font-bold text-primary">
                  {getInitials(userName)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-main">{userName}</p>
                {userEmail && <p className="truncate text-[11px] text-muted">{userEmail}</p>}
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold capitalize text-primary">
                    {userRole ?? roleLabel}
                  </span>
                  <StatusBadge status="active" size="sm" />
                </div>
              </div>
            </div>
          </div>

          {/* Alerts */}
          {(msg || error) && (
            <div className="px-3.5 pt-3 space-y-2">
              {msg && (
                <div className="rounded-xl border border-success/30 bg-success-subtle px-3 py-2 text-xs text-success">
                  {msg}
                </div>
              )}
              {error && (
                <div className="rounded-xl border border-danger/30 bg-danger-subtle px-3 py-2 text-xs text-danger">
                  {error}
                </div>
              )}
            </div>
          )}

          {/* Body: Scrollable Account List OR Add/Link Form */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {mode === "link" ? (
              <form onSubmit={handleLinkSubmit} className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-main">Link existing account</p>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("list");
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    &larr; Back
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-muted">
                  Verify an existing active LearnFlow account with its email and password. Passwords are never saved.
                </p>
                <label className="block text-[11px] font-semibold text-muted">
                  Account email
                  <input
                    type="email"
                    required
                    value={linkEmail}
                    onChange={(e) => setLinkEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="input mt-1 py-1.5 text-xs"
                    autoComplete="username"
                  />
                </label>
                <label className="block text-[11px] font-semibold text-muted">
                  Account password
                  <input
                    type="password"
                    required
                    value={linkPassword}
                    onChange={(e) => setLinkPassword(e.target.value)}
                    placeholder="Enter password"
                    className="input mt-1 py-1.5 text-xs"
                    autoComplete="current-password"
                  />
                </label>
                <div className="flex flex-col gap-2">
                  <button
                    type="submit"
                    disabled={linking}
                    className="btn w-full py-2 text-xs disabled:opacity-60"
                  >
                    {linking ? "Verifying..." : "Verify & Save Account"}
                  </button>
                  <button
                    type="button"
                    disabled={linking || !linkEmail.trim() || !linkPassword}
                    onClick={(e) => void handleLinkSubmit(e, true)}
                    className="btn-ghost w-full py-2 text-xs disabled:opacity-60"
                  >
                    {linking ? "Switching..." : "Verify & Switch Now"}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <>
                    {accounts.length >= 2 && (
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Filter linked accounts..."
                        className="input py-1.5 text-xs"
                        aria-label="Filter linked accounts"
                      />
                    )}

                    <div className="space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
                        Linked Accounts ({filteredAccounts.length})
                      </p>

                      {loading ? (
                        <p className="py-3 text-center text-xs text-muted">Loading linked accounts...</p>
                      ) : filteredAccounts.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted">
                          {accounts.length === 0
                            ? "No linked accounts yet. Add an existing account below."
                            : "No linked accounts match your search."}
                        </p>
                      ) : (
                        filteredAccounts.map((acc) => {
                          const isPrompting = activeSwitchId === acc.linked_user_id;
                          const isSwitching = switchingId === acc.linked_user_id;
                          const isRemoving = removingId === acc.linked_user_id;
                          const isActive = acc.status === "active";

                          return (
                            <div
                              key={acc.linked_user_id}
                              className="rounded-xl border border-border bg-surface-2/40 p-2.5 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                                    {getInitials(acc.full_name)}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-main">
                                      {acc.full_name}
                                    </p>
                                    <p className="truncate text-[11px] text-muted">
                                      {acc.email ?? "No email"}
                                    </p>
                                    <div className="mt-1 flex items-center gap-1.5">
                                      <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-semibold capitalize text-main border border-border">
                                        {acc.role}
                                      </span>
                                      {!isActive && <StatusBadge status={acc.status} size="sm" />}
                                    </div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={isRemoving}
                                  onClick={() => handleRemove(acc)}
                                  aria-label={`Remove ${acc.full_name}`}
                                  title="Unlink account"
                                  className="rounded-md px-1.5 py-1 text-[10px] font-semibold text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                                >
                                  {isRemoving ? "..." : "Remove"}
                                </button>
                              </div>

                              {isPrompting ? (
                                <div className="space-y-1.5 pt-1 border-t border-border/60">
                                  <input
                                    type="password"
                                    value={switchPassword}
                                    onChange={(e) => setSwitchPassword(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void handleSwitchConfirm(acc);
                                      }
                                    }}
                                    placeholder={`Password for ${acc.full_name}`}
                                    className="input py-1.5 text-xs"
                                    autoFocus
                                  />
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isSwitching || !switchPassword}
                                      onClick={() => handleSwitchConfirm(acc)}
                                      className="btn flex-1 py-1.5 text-[11px] disabled:opacity-60"
                                    >
                                      {isSwitching ? "Switching..." : "Confirm Switch"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSwitchId(null);
                                        setSwitchPassword("");
                                      }}
                                      className="btn-ghost py-1.5 px-2.5 text-[11px]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!isActive}
                                  onClick={() => {
                                    setActiveSwitchId(acc.linked_user_id);
                                    setSwitchPassword("");
                                    setError(null);
                                    setMsg(null);
                                  }}
                                  className="w-full rounded-lg border border-border bg-surface py-1.5 text-[11px] font-semibold text-main transition hover:border-primary hover:text-primary disabled:opacity-50"
                                >
                                  {isActive ? "Switch to this account" : `Unavailable (${acc.status})`}
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
              </>
            )}
          </div>

          {/* Pop-out Footer Actions */}
          <div className="border-t border-border/70 bg-surface-2/40 p-3 flex flex-col gap-2">
            {mode !== "link" && (
              <button
                type="button"
                onClick={openLinkMode}
                className="btn-ghost w-full px-3 py-2 text-xs"
              >
                + Add / Switch Account
              </button>
            )}
            <div className="flex items-center justify-between gap-2">
              <Link
                href="/profile"
                onClick={() => setOpen(false)}
                className="text-xs font-semibold text-muted hover:text-main"
              >
                Profile
              </Link>
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="text-xs font-semibold text-danger hover:underline"
                >
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
