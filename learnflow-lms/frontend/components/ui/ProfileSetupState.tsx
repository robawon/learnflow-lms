"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import GlowButton from "@/components/ui/GlowButton";
import Logo from "@/components/ui/Logo";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

interface ProfileSetupStateProps {
  accessToken?: string | null;
  autoAttempt?: boolean;
  initialMessage?: string;
  onReady?: (profile: Profile) => void;
}

// Friendly fallback shown when a signed-in user has no public.profiles row yet.
// Automatically calls POST /api/v1/me/ensure-profile once, with Retry and Sign out actions.
export default function ProfileSetupState({
  accessToken,
  autoAttempt = true,
  initialMessage = "",
  onReady,
}: ProfileSetupStateProps) {
  const [working, setWorking] = useState(autoAttempt);
  const [errorMsg, setErrorMsg] = useState(initialMessage);
  const [signingOut, setSigningOut] = useState(false);
  const attemptedRef = useRef(false);

  // Calls POST /api/v1/me/ensure-profile and routes the user once the profile exists.
  const runEnsureProfile = useCallback(async () => {
    setWorking(true);
    setErrorMsg("");

    try {
      let token = accessToken ?? null;
      if (!token) {
        const {
          data: { session },
        } = await createClient().auth.getSession();
        token = session?.access_token ?? null;
      }

      if (!token) {
        // When using an HttpOnly cookie only, reloading lets the Server Component retry securely.
        window.location.reload();
        return;
      }

      const res = await fetch("/api/v1/me/ensure-profile", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      const body = (await res.json().catch(() => null)) as {
        data?: Profile;
        error?: { message?: string };
      } | null;

      if (!res.ok || !body?.data) {
        setErrorMsg(
          body?.error?.message ||
            "Your account profile is still being finalized. Please try again in a moment."
        );
        return;
      }

      const profile = body.data;
      if (onReady) {
        onReady(profile);
        return;
      }

      if (profile.status === "pending") {
        await createClient().auth.signOut().catch(() => {});
        await fetch("/auth/signout", {
          method: "POST",
          headers: { Accept: "application/json" },
          credentials: "same-origin",
        }).catch(() => {});
        window.location.assign("/login?status=pending");
        return;
      }
      if (profile.status === "suspended") {
        window.location.assign("/suspended");
        return;
      }
      if (profile.status === "rejected") {
        window.location.assign("/rejected");
        return;
      }

      if (profile.role === "admin" || profile.role === "instructor" || profile.role === "student") {
        window.location.assign(`/${profile.role}`);
      } else {
        window.location.assign("/dashboard");
      }
    } catch {
      setErrorMsg("Could not reach the server right now. Please tap Retry in a moment.");
    } finally {
      setWorking(false);
    }
  }, [accessToken, onReady]);

  // Automatically attempt profile creation once on mount so normal delays self-heal seamlessly.
  useEffect(() => {
    if (!autoAttempt || attemptedRef.current) return;
    attemptedRef.current = true;
    void runEnsureProfile();
  }, [autoAttempt, runEnsureProfile]);

  // Signs the user out cleanly on both browser storage and HTTP-only cookie.
  async function handleSignOut() {
    setSigningOut(true);
    try {
      await createClient().auth.signOut().catch(() => {});
      await fetch("/auth/signout", {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      }).catch(() => {});
    } finally {
      window.location.assign("/login");
    }
  }

  return (
    <div className="min-h-screen bg-bg text-main flex flex-col">
      <header className="border-b border-border bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-8">
          <Logo />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 text-center shadow-lg space-y-5 animate-fade-in-up">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-subtle text-primary border border-primary/20">
            <svg
              className={`h-8 w-8 ${working ? "animate-spin" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          </div>

          <div className="space-y-2">
            <span className="inline-block rounded-full bg-warning-subtle px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-warning border border-warning/30">
              Account Setup
            </span>
            <h1 className="font-serif text-2xl font-bold text-main">
              We are finishing setting up your account
            </h1>
            <p className="text-sm text-muted leading-relaxed">
              {working
                ? "Please hold on for a moment while we complete your profile setup."
                : "Your login worked, and we are still finalizing your LearnFlow profile. You can retry below or sign out."}
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-warning/30 bg-warning-subtle p-3 text-xs font-medium text-warning leading-relaxed">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-2">
            <GlowButton
              type="button"
              variant="accent"
              size="lg"
              className="w-full"
              disabled={working || signingOut}
              onClick={() => void runEnsureProfile()}
            >
              {working ? "Setting up..." : "Retry"}
            </GlowButton>

            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="rounded-full border border-border bg-surface-2 px-5 py-2.5 text-sm font-semibold text-main hover:border-danger/40 hover:text-danger transition disabled:opacity-60"
            >
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
