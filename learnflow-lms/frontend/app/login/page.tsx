"use client";

import React, { useState } from "react";
import Link from "next/link";
import AuthCard from "@/components/ui/AuthCard";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import { createClient } from "@/lib/supabase/client";

// Checks whether a real Supabase project URL is configured.
function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return Boolean(url) && !url.includes("placeholder.supabase.co");
}

// Login page: split screen accepting institutional ID code OR email address.
export default function LoginPage({
  searchParams,
}: {
  searchParams: { msg?: string; error?: string; identifier?: string };
}) {
  const [identifier, setIdentifier] = useState(searchParams.identifier ?? "");
  const [password, setPassword] = useState("");
  const [rememberDevice, setRememberDevice] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(searchParams.error ?? "");

  const configured = isSupabaseConfigured();

  // Routes a verified profile to forced password change, suspension notice, or role portal.
  function routeByProfile(profile: { role?: string; status?: string; must_change_password?: boolean }) {
    if (profile.status === "suspended") {
      window.location.assign("/suspended");
      return;
    }
    if (profile.status === "rejected") {
      window.location.assign(
        "/login?error=" + encodeURIComponent("Your account is inactive. Contact your administrator.")
      );
      return;
    }
    if (profile.must_change_password) {
      window.location.assign("/change-password");
      return;
    }
    if (profile.role === "department_head") {
      window.location.assign("/department-head");
      return;
    }
    if (profile.role === "admin" || profile.role === "instructor" || profile.role === "student") {
      window.location.assign(`/${profile.role}`);
      return;
    }
    window.location.assign("/dashboard");
  }

  // Stores the session in Supabase browser client and HTTP-only server cookie.
  async function saveSession(accessToken: string, refreshToken: string) {
    const supabase = createClient();
    await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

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
        remember: rememberDevice,
      }),
    });
    if (!sessionRes.ok && !document.cookie.includes("sb-")) {
      throw new Error("Sign-in succeeded, but your browser blocked saving the login cookie.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");

    if (!configured) {
      setErrorMsg(
        "Supabase is not connected yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in your environment and reload."
      );
      return;
    }

    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      setErrorMsg("Enter your ID or email and password.");
      return;
    }

    setLoading(true);
    try {
      // Primary path: backend POST /api/v1/auth/login (supports institutional ID code + email + lockout).
      const apiRes = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: cleanId, password }),
      });

      if (apiRes.ok) {
        const json = (await apiRes.json()) as {
          data?: {
            session?: { access_token: string; refresh_token: string };
            user?: { role?: string; status?: string; must_change_password?: boolean };
          };
        };
        if (json.data?.session?.access_token && json.data?.session?.refresh_token) {
          await saveSession(json.data.session.access_token, json.data.session.refresh_token);
          routeByProfile(json.data.user ?? {});
          return;
        }
      }

      const apiBody = (await apiRes.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;

      // Graceful fallback for email login when backend service_role is not yet configured.
      if (apiBody?.error?.code === "ID_LOGIN_NOT_CONFIGURED" && !cleanId.includes("@")) {
        setErrorMsg(apiBody.error.message || "ID login is not configured yet.");
        return;
      }
      if (apiRes.status >= 400 && apiRes.status < 500 && apiBody?.error?.code !== "ID_LOGIN_NOT_CONFIGURED") {
        setErrorMsg(apiBody?.error?.message || "Invalid ID, email, or password.");
        return;
      }

      // If the backend login route is unavailable/older deploy, fall back to direct Supabase email login.
      if (!cleanId.includes("@")) {
        setErrorMsg(apiBody?.error?.message || "Invalid ID, email, or password.");
        return;
      }

      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanId,
        password,
      });
      if (error || !data.session) {
        setErrorMsg("Invalid ID, email, or password.");
        return;
      }

      await saveSession(data.session.access_token, data.session.refresh_token);
      const meRes = await fetch("/api/v1/me", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (meRes.ok) {
        const meJson = (await meRes.json()) as {
          data?: { role?: string; status?: string; must_change_password?: boolean };
        };
        routeByProfile(meJson.data ?? {});
      } else {
        window.location.assign("/dashboard");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in with your institutional ID or email address."
      footerText="Need an account? Contact your department or administrator."
      notice={
        !configured
          ? "Preview mode: Add SUPABASE_URL and SUPABASE_ANON_KEY in your environment to enable sign-in."
          : undefined
      }
    >
      <Flash msg={searchParams.msg} error={errorMsg || undefined} />

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            User ID or email
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
              </svg>
            </div>
            <input
              name="identifier"
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. 0001/26 or name@learnflow.edu"
              autoComplete="username"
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
              autoComplete="current-password"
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

        <label className="flex items-start gap-2.5 text-xs text-muted cursor-pointer select-none pt-1">
          <input
            type="checkbox"
            checked={rememberDevice}
            onChange={(e) => setRememberDevice(e.target.checked)}
            className="mt-0.5 rounded border-border accent-primary"
          />
          <span>
            <span className="font-medium text-main">Remember on this device</span>
            <span className="block text-[11px] text-muted">
              Only check on a personal device to switch accounts quickly without re-entering your password.
            </span>
          </span>
        </label>

        <div className="pt-2">
          <GlowButton variant="accent" size="lg" className="w-full" disabled={loading}>
            <span>{loading ? "Signing in..." : "Sign in"}</span>
            {!loading && <span aria-hidden="true">&rarr;</span>}
          </GlowButton>
        </div>
      </form>
    </AuthCard>
  );
}
