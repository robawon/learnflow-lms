"use client";

import React from "react";

// Root-level error boundary so unexpected layout exceptions render a friendly recovery UI instead of a blank screen.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f6f1ea] text-[#1f1812] flex items-center justify-center px-4 py-12 font-sans">
        <div className="w-full max-w-lg rounded-3xl border border-[#dfd5c8] bg-white p-8 shadow-sm space-y-5 text-center">
          <h1 className="text-2xl font-bold">Something went wrong</h1>
          <p className="text-sm text-[#6d5d4e] leading-relaxed">
            {error.message || "A server error occurred while loading this page."}
          </p>
          {error.digest && (
            <p className="text-xs font-mono text-[#6d5d4e]">Reference: {error.digest}</p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-full bg-[#7c5333] px-5 py-2.5 text-sm font-semibold text-white"
            >
              Try again
            </button>
            <a
              href="/login"
              className="rounded-full border border-[#dfd5c8] px-5 py-2.5 text-sm font-semibold text-[#1f1812]"
            >
              Back to login
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
