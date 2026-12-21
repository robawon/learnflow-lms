"use client";

import React from "react";
import Link from "next/link";

// App-level error boundary so server or client exceptions show a helpful message instead of a blank digest screen.
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-bg text-main flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-8 shadow-sm space-y-5 text-center">
        <span className="inline-block rounded-full bg-danger-subtle px-3 py-1 text-xs font-bold uppercase tracking-wider text-danger">
          Something went wrong
        </span>
        <h1 className="font-serif text-2xl font-bold text-main">
          We hit an unexpected error
        </h1>
        <p className="text-sm text-muted leading-relaxed">
          {error.message || "The server could not complete this request. Please try again or sign in again."}
        </p>
        {error.digest && (
          <p className="text-xs font-mono text-muted">Reference: {error.digest}</p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition"
          >
            Try again
          </button>
          <Link
            href="/login"
            className="rounded-full border border-border bg-surface-2 px-5 py-2.5 text-sm font-semibold text-main hover:border-primary transition"
          >
            Back to login
          </Link>
        </div>
      </div>
    </div>
  );
}
