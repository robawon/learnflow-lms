"use client";

import React, { useState } from "react";
import Link from "next/link";
import AuthCard from "@/components/ui/AuthCard";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import PendingApprovalModal from "@/components/ui/PendingApprovalModal";
import ProfileSetupState from "@/components/ui/ProfileSetupState";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

const WAITING_FOR_APPROVAL_MSG =
  "Waiting for admin's approval. Your instructor account is currently under review, and you will be able to sign in once an administrator approves it.";

// Checks whether a real Supabase project URL is configured.
function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return Boolean(url) && !url.includes("placeholder.supabase.co");
}

// Login page: split screen with students hero on left and credentials card on right.
export default function LoginPage({
  searchParams,
}: {
  searchParams: { msg?: string; error?: string; status?: string };
}) {
  const isInitialPending = searchParams.status === "pending";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(searchParams.error ?? "");
  const [pendingNotice, setPendingNotice] = useState(isInitialPending ? WAITING_FOR_APPROVAL_MSG : "");
  const [pendingModalOpen, setPendingModalOpen] = useState(isInitialPending);
  const [pendingEmail, setPendingEmail] = useState("");
  const [missingProfileToken, setMissingProfileToken] = useState<string | null>(null);

  const configured = isSupabaseConfigured();

  // Routes a loaded profile to its status notice or role portal.
  async function handleResolvedProfile(
    supabase: ReturnType<typeof createClient>,
    profile: { role?: string; status?: string } | undefined,
    serverSessionSaved: boolean,
    userEmail: string
  ) {
    if (profile?.status === "pending") {
      // End the pending session right away so the user stays cleanly on /login with the approval message.
      await supabase.auth.signOut().catch(() => {});
      await fetch("/auth/signout", {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      }).catch(() => {});
      setPendingEmail(userEmail);
      setPendingNotice(WAITING_FOR_APPROVAL_MSG);
      setPendingModalOpen(true);
      setMissingProfileToken(null);
      return;
    }

    if (!serverSessionSaved && !document.cookie.includes("sb-")) {
      setErrorMsg(
        "Sign-in succeeded, but your browser blocked saving the login cookie. Open this site in its own tab and allow cookies."
      );
      return;
    }

    if (profile?.status === "suspended") {
      window.location.assign("/suspended");
    } else if (profile?.status === "rejected") {
      window.location.assign("/rejected");
    } else if (profile?.role === "admin" || profile?.role === "instructor" || profile?.role === "student") {
      window.location.assign(`/${profile.role}`);
    } else {
      window.location.assign("/dashboard");
    }
  }

  // Signs the user in directly through Supabase Auth in the browser and routes via /dashboard.
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setPendingNotice("");

    if (!configured) {
      setErrorMsg(
        "Supabase is not connected yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Secrets and reload."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      const accessToken = data.session?.access_token;
      if (!accessToken) {
        setErrorMsg("Sign-in did not return a session token. Check your Supabase Auth configuration.");
        return;
      }

      // Save the verified compact access token in an HTTP-only cookie so middleware and Server Components see it immediately.
      let serverSessionSaved = false;
      try {
        const sessionRes = await fetch("/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ access_token: accessToken }),
        });

        if (sessionRes.ok) {
          serverSessionSaved = true;
        } else if (!document.cookie.includes("sb-")) {
          const body = (await sessionRes.json().catch(() => null)) as { error?: { message?: string } } | null;
          setErrorMsg(
            body?.error?.message ||
              `Could not save session cookies (/auth/session returned HTTP ${sessionRes.status}).`
          );
          return;
        }
      } catch {
        if (!document.cookie.includes("sb-")) {
          setErrorMsg("Could not reach /auth/session and no browser login cookie was saved.");
          return;
        }
      }

      // Check backend /api/v1/me before leaving /login so missing backend config or profile rows show an exact error.
      const meRes = await fetch("/api/v1/me", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      let profile: { role?: string; status?: string } | undefined;

      if (!meRes.ok) {
        const body = (await meRes.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;
        const isMissing =
          meRes.status === 404 ||
          body?.error?.code === "PROFILE_MISSING" ||
          (body?.error?.message ?? "").toLowerCase().includes("user profile not found");

        if (isMissing) {
          // Automatically try to create the missing profile once using verified Auth metadata.
          const ensureRes = await fetch("/api/v1/me/ensure-profile", {
            method: "POST",
            cache: "no-store",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
          });

          if (ensureRes.ok) {
            const ensureJson = (await ensureRes.json().catch(() => null)) as {
              data?: Profile;
            } | null;
            profile = ensureJson?.data;
          } else {
            setMissingProfileToken(accessToken);
            return;
          }
        } else {
          const detail =
            body?.error?.message ||
            `Could not reach the backend API (/api/v1/me returned HTTP ${meRes.status}). Check BACKEND_URL in your frontend environment variables.`;
          setErrorMsg(detail);
          return;
        }
      } else {
        const meJson = (await meRes.json().catch(() => null)) as {
          data?: { role?: string; status?: string };
        } | null;
        profile = meJson?.data;
      }

      if (!profile) {
        setMissingProfileToken(accessToken);
        return;
      }

      await handleResolvedProfile(supabase, profile, serverSessionSaved, email.trim());
      return;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (missingProfileToken) {
    return (
      <ProfileSetupState
        accessToken={missingProfileToken}
        autoAttempt={false}
        onReady={(resolvedProfile) => {
          void handleResolvedProfile(createClient(), resolvedProfile, true, email.trim());
        }}
      />
    );
  }

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to your account to continue your learning journey."
      footerText="Don't have an account yet?"
      footerLinkText="Create account"
      footerLinkHref="/register"
      notice={
        !configured
          ? "Preview mode: Add SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Secrets to enable sign-in."
          : undefined
      }
    >
      {pendingNotice && (
        <div
          role="status"
          className="mb-3 flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-subtle p-3.5 text-sm font-medium text-warning shadow-sm animate-fade-in-up"
        >
          <svg className="mt-0.5 h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span>{pendingNotice}</span>
        </div>
      )}

      <Flash msg={searchParams.msg} error={errorMsg || searchParams.error || undefined} />

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            Email address
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
              </svg>
            </div>
            <input
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@learnflow.edu"
              required
              className="input pl-10"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted">
              Password
            </label>
            <Link href="/forgot-password" className="text-xs font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              required
              className="input pl-10 pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-muted hover:text-main"
            >
              {showPassword ? (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                </svg>
              ) : (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
              )}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <GlowButton variant="accent" size="lg" className="w-full" disabled={loading}>
            <span>{loading ? "Signing in..." : "Sign in"}</span>
            {!loading && <span aria-hidden="true">&rarr;</span>}
          </GlowButton>
        </div>
      </form>

      <PendingApprovalModal
        open={pendingModalOpen}
        title="Waiting for approval"
        message={WAITING_FOR_APPROVAL_MSG}
        email={pendingEmail || undefined}
        detail="Please check back after an administrator approves your instructor application."
        closeLabel="Okay, got it"
        onClose={() => setPendingModalOpen(false)}
      />
    </AuthCard>
  );
}
