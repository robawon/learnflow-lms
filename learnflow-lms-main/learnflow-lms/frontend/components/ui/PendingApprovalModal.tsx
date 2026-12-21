"use client";

import React from "react";
import Link from "next/link";
import GlowButton from "@/components/ui/GlowButton";

interface PendingApprovalModalProps {
  open: boolean;
  title?: string;
  message: string;
  detail?: string;
  email?: string;
  primaryHref?: string;
  primaryLabel?: string;
  onClose?: () => void;
  closeLabel?: string;
}

// Pop-out modal shown after instructor application submission or when a pending instructor tries to sign in.
export default function PendingApprovalModal({
  open,
  title = "Waiting for admin's approval",
  message,
  detail,
  email,
  primaryHref,
  primaryLabel = "Go to sign in",
  onClose,
  closeLabel = "Close",
}: PendingApprovalModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-approval-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-3xl border border-warning/40 bg-surface p-8 text-center shadow-2xl space-y-5 animate-fade-in-up">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-warning-subtle text-warning border border-warning/30">
          <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </div>

        <div className="space-y-2">
          <span className="inline-block rounded-full bg-warning-subtle px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-warning border border-warning/30">
            Pending Admin Review
          </span>
          <h2 id="pending-approval-title" className="font-serif text-2xl font-bold text-main">
            {title}
          </h2>
          <p className="text-sm text-muted leading-relaxed">{message}</p>
          {email && (
            <p className="rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs font-medium text-main">
              Account: <span className="font-semibold">{email}</span>
            </p>
          )}
          {detail && <p className="text-xs text-muted leading-relaxed">{detail}</p>}
        </div>

        <div className="flex flex-col gap-2.5 pt-2">
          {primaryHref ? (
            <Link href={primaryHref} className="w-full">
              <GlowButton type="button" variant="accent" size="lg" className="w-full">
                {primaryLabel}
              </GlowButton>
            </Link>
          ) : (
            onClose && (
              <GlowButton type="button" variant="accent" size="lg" className="w-full" onClick={onClose}>
                {closeLabel}
              </GlowButton>
            )
          )}

          {primaryHref && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-border bg-surface-2 px-5 py-2.5 text-xs font-semibold text-main hover:border-primary transition"
            >
              {closeLabel}
            </button>
          )}

          {primaryHref && !onClose && (
            <Link
              href="/"
              className="rounded-full border border-border bg-surface-2 px-5 py-2.5 text-xs font-semibold text-main hover:border-primary transition"
            >
              Back to home
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
