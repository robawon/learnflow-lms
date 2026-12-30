"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import StatusBadge from "@/components/ui/StatusBadge";
import { createClient } from "@/lib/supabase/client";
import type { AccountStatus, Role } from "@/lib/types";

interface RememberedAccount {
  id: string;
  full_name: string;
  email: string | null;
  user_code: string | null;
  role: Role;
  status: AccountStatus;
  last_used_at: string;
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

// Formats role codes cleanly for badges.
function formatRoleLabel(role: string): string {
  return role.replace(/_/g, " ");
}

// Passwordless Switch Account pop-out backed exclusively by an AES-256-GCM encrypted
// httpOnly cookie (rotated refresh tokens live only on the server; zero localStorage or passwords).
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
  const [mode, setMode] = useState<"list" | "add">("list");

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<RememberedAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  const [addIdentifier, setAddIdentifier] = useState("");
  const [addPassword, setAddPassword] = useState("");
  const [rememberAdded, setRememberAdded] = useState(true);
  const [submittingAdd, setSubmittingAdd] = useState(false);

  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [togglingCurrent, setTogglingCurrent] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [persistentKey, setPersistentKey] = useState(true);

  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Clean up any legacy metadata-only localStorage keys from the previous switcher implementation.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith("learnflow_linked_accounts_")) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  // Keep already-remembered accounts' rotated Supabase refresh tokens fresh while browsing.
  useEffect(() => {
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED" && session?.access_token && session.refresh_token) {
        void fetch("/auth/accounts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "LearnFlow",
          },
          credentials: "same-origin",
          body: JSON.stringify({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
            onlyIfSaved: true,
          }),
        }).catch(() => undefined);
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Loads remembered accounts from the server-decrypted httpOnly cookie (safe metadata only).
  async function loadAccounts() {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [sessionRes, cookieRes] = await Promise.all([
        supabase.auth.getSession(),
        fetch("/auth/accounts", {
          cache: "no-store",
          credentials: "same-origin",
        }),
      ]);

      setCurrentUserId(sessionRes.data.session?.user?.id ?? null);

      if (!cookieRes.ok) {
        setError("Could not load saved accounts.");
        return;
      }

      const json = (await cookieRes.json()) as {
        data?: RememberedAccount[];
        persistentKey?: boolean;
      };
      setAccounts(Array.isArray(json.data) ? json.data : []);
      if (typeof json.persistentKey === "boolean") {
        setPersistentKey(json.persistentKey);
      }
    } catch {
      setError("Could not load saved accounts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    void loadAccounts();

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
  }, [open]);

  const isCurrentRemembered = useMemo(
    () => Boolean(currentUserId && accounts.some((a) => a.id === currentUserId)),
    [accounts, currentUserId]
  );

  const otherAccounts = useMemo(() => {
    const others = currentUserId ? accounts.filter((a) => a.id !== currentUserId) : accounts;
    const q = search.trim().toLowerCase();
    if (!q) return others;
    return others.filter(
      (a) =>
        a.full_name.toLowerCase().includes(q) ||
        (a.email ?? "").toLowerCase().includes(q) ||
        (a.user_code ?? "").toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q)
    );
  }, [accounts, currentUserId, search]);

  // Routes user cleanly after establishing a new session.
  function navigateForUser(user: { role?: string; status?: string; must_change_password?: boolean }) {
    if (user.status === "suspended") {
      window.location.assign("/suspended");
      return;
    }
    if (user.must_change_password) {
      window.location.assign("/change-password");
      return;
    }
    window.location.assign("/dashboard");
  }

  // Opt-in toggle to remember or forget the currently active account on this device.
  async function handleToggleRememberCurrent() {
    if (togglingCurrent || !currentUserId) return;
    setTogglingCurrent(true);
    setError(null);
    setMsg(null);

    try {
      if (isCurrentRemembered) {
        const res = await fetch(`/auth/accounts/${encodeURIComponent(currentUserId)}`, {
          method: "DELETE",
          headers: { "X-Requested-With": "LearnFlow" },
          credentials: "same-origin",
        });
        const json = (await res.json().catch(() => null)) as {
          data?: RememberedAccount[];
          error?: { message?: string };
        } | null;
        if (!res.ok) {
          throw new Error(json?.error?.message || "Could not remove this account.");
        }
        setAccounts(Array.isArray(json?.data) ? json.data : []);
        setMsg("This account will no longer be remembered on this device.");
      } else {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token || !session.refresh_token) {
          throw new Error("Active session unavailable. Please sign in again.");
        }
        const res = await fetch("/auth/accounts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "LearnFlow",
          },
          credentials: "same-origin",
          body: JSON.stringify({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          data?: RememberedAccount[];
          error?: { message?: string };
        } | null;
        if (!res.ok) {
          throw new Error(json?.error?.message || "Could not remember this account.");
        }
        setAccounts(Array.isArray(json?.data) ? json.data : []);
        setMsg("Current account remembered on this device for quick switching.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update remembered account.");
    } finally {
      setTogglingCurrent(false);
    }
  }

  // Passwordlessly switches to a remembered account using its server-encrypted refresh token.
  async function handlePasswordlessSwitch(account: RememberedAccount) {
    if (switchingId) return;
    setSwitchingId(account.id);
    setError(null);
    setMsg(null);

    try {
      const supabase = createClient();
      const {
        data: { session: currentSession },
      } = await supabase.auth.getSession();

      const res = await fetch("/auth/accounts/switch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "LearnFlow",
        },
        credentials: "same-origin",
        body: JSON.stringify({
          userId: account.id,
          current_access_token: currentSession?.access_token,
          current_refresh_token: currentSession?.refresh_token,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        data?: {
          user: { role?: string; status?: string; must_change_password?: boolean };
          session: { access_token: string; refresh_token: string };
          accounts?: RememberedAccount[];
          persistentKey?: boolean;
        };
        accounts?: RememberedAccount[];
        persistentKey?: boolean;
        error?: { code?: string; message?: string };
      } | null;

      if (!res.ok || !json?.data?.session) {
        if (Array.isArray(json?.accounts)) {
          setAccounts(json.accounts);
        }
        if (typeof json?.persistentKey === "boolean") {
          setPersistentKey(json.persistentKey);
        }
        // If session expired/revoked, prefill add form so the user can sign back in effortlessly.
        if (json?.error?.code === "SAVED_SESSION_EXPIRED") {
          setAddIdentifier(account.user_code || account.email || "");
          setAddPassword("");
          setMode("add");
        }
        setError(json?.error?.message || "This saved session expired. Please sign in again.");
        setSwitchingId(null);
        return;
      }

      const { error: setErr } = await supabase.auth.setSession({
        access_token: json.data.session.access_token,
        refresh_token: json.data.session.refresh_token,
      });
      if (setErr) {
        throw new Error(setErr.message);
      }

      setOpen(false);
      navigateForUser(json.data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch accounts.");
      setSwitchingId(null);
    }
  }

  // Signs in to another account by User ID or email, optionally remembering it on this device.
  async function handleAddAccountSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingAdd) return;

    const cleanId = addIdentifier.trim();
    if (!cleanId || !addPassword) {
      setError("Enter an ID or email and password.");
      return;
    }

    setSubmittingAdd(true);
    setError(null);
    setMsg(null);

    try {
      let accessToken: string | null = null;
      let refreshToken: string | null = null;
      let nextUser: { role?: string; status?: string; must_change_password?: boolean } = {};

      const apiRes = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: cleanId, password: addPassword }),
      });

      if (apiRes.ok) {
        const json = (await apiRes.json()) as {
          data?: {
            session?: { access_token: string; refresh_token: string };
            user?: { role?: string; status?: string; must_change_password?: boolean };
          };
        };
        accessToken = json.data?.session?.access_token ?? null;
        refreshToken = json.data?.session?.refresh_token ?? null;
        nextUser = json.data?.user ?? {};
      } else {
        const apiBody = (await apiRes.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;

        if (apiBody?.error?.code === "ID_LOGIN_NOT_CONFIGURED" && cleanId.includes("@")) {
          const supabase = createClient();
          const { data, error: signErr } = await supabase.auth.signInWithPassword({
            email: cleanId,
            password: addPassword,
          });
          if (signErr || !data.session) {
            throw new Error("Invalid ID, email, or password.");
          }
          accessToken = data.session.access_token;
          refreshToken = data.session.refresh_token;
        } else {
          throw new Error(apiBody?.error?.message || "Invalid ID, email, or password.");
        }
      }

      if (!accessToken || !refreshToken) {
        throw new Error("Could not sign in to that account.");
      }

      const supabase = createClient();
      // Preserve the account we are switching away from so the user can switch back without re-entering its password.
      const {
        data: { session: leavingSession },
      } = await supabase.auth.getSession();
      if (leavingSession?.access_token && leavingSession.refresh_token) {
        await fetch("/auth/accounts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "LearnFlow",
          },
          credentials: "same-origin",
          body: JSON.stringify({
            access_token: leavingSession.access_token,
            refresh_token: leavingSession.refresh_token,
            onlyIfSaved: !rememberAdded,
          }),
        }).catch(() => undefined);
      }

      const { error: setErr } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (setErr) throw new Error(setErr.message);

      const sessionRes = await fetch("/auth/session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "LearnFlow",
        },
        credentials: "same-origin",
        body: JSON.stringify({
          access_token: accessToken,
          refresh_token: refreshToken,
          remember: rememberAdded,
        }),
      });
      if (!sessionRes.ok) {
        throw new Error("Signed in, but could not update the browser session cookie.");
      }

      setAddIdentifier("");
      setAddPassword("");
      setRememberAdded(true);
      setOpen(false);
      navigateForUser(nextUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid ID, email, or password.");
    } finally {
      setSubmittingAdd(false);
    }
  }

  // Forgets one remembered account from the encrypted device cookie.
  async function handleForget(account: RememberedAccount) {
    if (removingId) return;
    setRemovingId(account.id);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/auth/accounts/${encodeURIComponent(account.id)}`, {
        method: "DELETE",
        headers: { "X-Requested-With": "LearnFlow" },
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as {
        data?: RememberedAccount[];
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        throw new Error(json?.error?.message || "Could not remove saved account.");
      }
      setAccounts(Array.isArray(json?.data) ? json.data : []);
      setMsg(`Removed ${account.full_name} from this device.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove saved account.");
    } finally {
      setRemovingId(null);
    }
  }

  // Signs out of all accounts and clears the encrypted device cookie.
  async function handleSignOutAll() {
    if (signingOutAll) return;
    setSigningOutAll(true);
    setError(null);
    try {
      const res = await fetch("/auth/signout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Requested-With": "LearnFlow",
        },
        credentials: "same-origin",
        body: JSON.stringify({ scope: "all" }),
      });
      if (!res.ok) {
        throw new Error("Could not sign out of all accounts.");
      }
      window.location.assign("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign out of all accounts.");
      setSigningOutAll(false);
    }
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
          className={`absolute z-[70] ${popoverPosition} flex max-h-[min(35rem,calc(100vh-3rem))] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl`}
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
                <div className="mt-1 flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold capitalize text-primary">
                      {formatRoleLabel(userRole ?? roleLabel)}
                    </span>
                    <StatusBadge status="active" size="sm" />
                  </div>
                  {currentUserId && (
                    <button
                      type="button"
                      disabled={togglingCurrent}
                      onClick={() => void handleToggleRememberCurrent()}
                      className="text-[10px] font-semibold text-primary hover:underline disabled:opacity-50"
                    >
                      {togglingCurrent
                        ? "..."
                        : isCurrentRemembered
                          ? "Forget device"
                          : "Remember"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Alerts */}
          {(!persistentKey || msg || error) && (
            <div className="px-3.5 pt-3 space-y-2">
              {!persistentKey && (
                <div className="rounded-xl border border-warning/40 bg-warning-subtle/60 px-3 py-2 text-[11px] text-main">
                  Add <code className="font-mono text-[10px]">ACCOUNT_SWITCHER_SECRET</code> to your frontend Vercel environment variables and redeploy so saved accounts persist across switches.
                </div>
              )}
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

          {/* Body: Scrollable Remembered List OR Add Account Form */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {mode === "add" ? (
              <form onSubmit={handleAddAccountSubmit} className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-main">Sign in to another account</p>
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
                  Use an institutional ID or email and password. Passwords are never saved.
                </p>
                <label className="block text-[11px] font-semibold text-muted">
                  User ID or email
                  <input
                    type="text"
                    required
                    value={addIdentifier}
                    onChange={(e) => setAddIdentifier(e.target.value)}
                    placeholder="0001/26 or name@learnflow.edu"
                    className="input mt-1 py-1.5 text-xs"
                    autoComplete="username"
                  />
                </label>
                <label className="block text-[11px] font-semibold text-muted">
                  Password
                  <input
                    type="password"
                    required
                    value={addPassword}
                    onChange={(e) => setAddPassword(e.target.value)}
                    placeholder="Enter password"
                    className="input mt-1 py-1.5 text-xs"
                    autoComplete="current-password"
                  />
                </label>
                <label className="flex items-start gap-2 text-[11px] text-muted cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberAdded}
                    onChange={(e) => setRememberAdded(e.target.checked)}
                    className="mt-0.5 rounded border-border accent-primary"
                  />
                  <span>
                    <span className="font-semibold text-main">Remember on this device</span>
                    <span className="block text-[10px] text-muted">
                      Only check on a personal device to switch back without re-entering a password.
                    </span>
                  </span>
                </label>
                <button
                  type="submit"
                  disabled={submittingAdd || !addIdentifier.trim() || !addPassword}
                  className="btn w-full py-2 text-xs disabled:opacity-60"
                >
                  {submittingAdd ? "Signing in..." : "Sign in & switch"}
                </button>
              </form>
            ) : (
              <>
                {otherAccounts.length >= 2 && (
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter saved accounts..."
                    className="input py-1.5 text-xs"
                    aria-label="Filter saved accounts"
                  />
                )}

                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Remembered on this device ({otherAccounts.length})
                  </p>

                  {loading ? (
                    <p className="py-3 text-center text-xs text-muted">Loading saved accounts...</p>
                  ) : otherAccounts.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted">
                      No other accounts remembered yet. Sign in to another account below and check &ldquo;Remember on this device&rdquo; on a personal device.
                    </p>
                  ) : (
                    otherAccounts.map((acc) => {
                      const isSwitching = switchingId === acc.id;
                      const isRemoving = removingId === acc.id;
                      const isActive = acc.status === "active";

                      return (
                        <div
                          key={acc.id}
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
                                  {acc.user_code ? `${acc.user_code} · ` : ""}
                                  {acc.email ?? "No email"}
                                </p>
                                <div className="mt-1 flex items-center gap-1.5">
                                  <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-semibold capitalize text-main border border-border">
                                    {formatRoleLabel(acc.role)}
                                  </span>
                                  {!isActive && <StatusBadge status={acc.status} size="sm" />}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={isRemoving || isSwitching}
                              onClick={() => void handleForget(acc)}
                              aria-label={`Remove ${acc.full_name}`}
                              title="Forget on this device"
                              className="rounded-md px-1.5 py-1 text-[10px] font-semibold text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                            >
                              {isRemoving ? "..." : "Remove"}
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={!isActive || Boolean(switchingId)}
                            onClick={() => void handlePasswordlessSwitch(acc)}
                            className="w-full rounded-lg border border-border bg-surface py-1.5 text-[11px] font-semibold text-main transition hover:border-primary hover:text-primary disabled:opacity-50"
                          >
                            {isSwitching
                              ? "Switching..."
                              : isActive
                                ? "Switch account"
                                : `Unavailable (${acc.status})`}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>

          {/* Pop-out Footer Actions */}
          <div className="border-t border-border/70 bg-surface-2/40 p-3 flex flex-col gap-2">
            {mode !== "add" && (
              <button
                type="button"
                onClick={() => {
                  setMode("add");
                  setError(null);
                  setMsg(null);
                }}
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
              <div className="flex items-center gap-3">
                {accounts.length > 0 && (
                  <button
                    type="button"
                    disabled={signingOutAll}
                    onClick={() => void handleSignOutAll()}
                    className="text-xs font-semibold text-muted hover:text-danger disabled:opacity-50"
                  >
                    {signingOutAll ? "Signing out..." : "Sign out of all"}
                  </button>
                )}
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
        </div>
      )}
    </div>
  );
}
