"use client";

import React, { useState } from "react";
import AuthCard from "@/components/ui/AuthCard";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import { createClient } from "@/lib/supabase/client";

// Forced first-login / post-reset password change page built with existing AuthCard.
export default function ChangePasswordPage() {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");

    if (newPassword.length < 10) {
      setErrorMsg("Choose a password with at least 10 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) {
        setErrorMsg(updateErr.message);
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const accessToken = session?.access_token;
      if (accessToken) {
        // Refresh HTTP-only access token cookie and rotate saved refresh token if remembered.
        await fetch("/auth/session", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "LearnFlow",
          },
          credentials: "same-origin",
          body: JSON.stringify({
            access_token: accessToken,
            refresh_token: session?.refresh_token,
          }),
        }).catch(() => undefined);

        // Clear profiles.must_change_password through SECURITY DEFINER RPC.
        const clearRes = await fetch("/api/v1/auth/complete-password-change", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
        });
        if (!clearRes.ok) {
          const body = (await clearRes.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          setErrorMsg(
            body?.error?.message ||
              "Password updated, but could not clear the reset flag. Contact your administrator."
          );
          return;
        }
      }

      window.location.assign("/dashboard");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Set your password"
      subtitle="For your security, please replace your temporary password before continuing."
      footerText="Use at least 10 characters with a mix of letters, numbers, and symbols."
    >
      <Flash error={errorMsg || undefined} />

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            New password
          </label>
          <input
            type={showPassword ? "text" : "password"}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="At least 10 characters"
            required
            minLength={10}
            autoComplete="new-password"
            className="input"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            Confirm new password
          </label>
          <input
            type={showPassword ? "text" : "password"}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repeat new password"
            required
            minLength={10}
            autoComplete="new-password"
            className="input"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={showPassword}
            onChange={(e) => setShowPassword(e.target.checked)}
            className="rounded border-border"
          />
          <span>Show passwords</span>
        </label>

        <div className="pt-2">
          <GlowButton variant="accent" size="lg" className="w-full" disabled={loading}>
            {loading ? "Updating password..." : "Save password & continue"}
          </GlowButton>
        </div>
      </form>
    </AuthCard>
  );
}
