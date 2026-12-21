"use client";

import React, { useState } from "react";
import AuthCard from "@/components/ui/AuthCard";
import Flash from "@/components/ui/Flash";
import GlowButton from "@/components/ui/GlowButton";
import { createClient } from "@/lib/supabase/client";

// Forgot password page: sends a Supabase password reset email with a callback to /reset-password.
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setError("");
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    if (!supabaseUrl || supabaseUrl.includes("placeholder.supabase.co")) {
      setError(
        "Supabase is not connected yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Secrets and reload."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const redirectTo =
        typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo,
      });
      if (resetError) {
        setError(resetError.message);
      } else {
        setMsg("Password reset instructions have been sent to your email address.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset email.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Reset password"
      subtitle="Enter the email address linked to your LearnFlow account."
      footerText="Remembered your password?"
      footerLinkText="Back to sign in"
      footerLinkHref="/login"
    >
      <Flash msg={msg || undefined} error={error || undefined} />

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            Email address
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@learnflow.edu"
            required
            className="input"
          />
        </div>

        <GlowButton variant="primary" size="lg" className="w-full" disabled={loading}>
          <span>{loading ? "Sending..." : "Send reset link"}</span>
        </GlowButton>
      </form>
    </AuthCard>
  );
}
