"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import AuthCard from "@/components/ui/AuthCard";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import { createClient } from "@/lib/supabase/client";

// Reset password page: completes Supabase Auth password recovery flow and redirects to login.
export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      router.push(`/login?msg=${encodeURIComponent("Your password has been updated. Please sign in.")}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Set new password"
      subtitle="Choose a strong new password for your LearnFlow account."
      footerText="Want to sign in instead?"
      footerLinkText="Back to sign in"
      footerLinkHref="/login"
    >
      <Flash error={error || undefined} />

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            New password
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
            className="input"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            Confirm new password
          </label>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            minLength={6}
            required
            className="input"
          />
        </div>

        <GlowButton variant="primary" size="lg" className="w-full" disabled={loading}>
          <span>{loading ? "Saving..." : "Update password"}</span>
        </GlowButton>
      </form>
    </AuthCard>
  );
}
