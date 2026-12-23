"use client";

import { useState } from "react";
import GlowButton from "@/components/ui/GlowButton";
import { type CertificateDisplayData, exportCertificatePdf } from "./certificatePdf";

// Client button that renders the luxury navy-and-gold certificate onto a high-res canvas and saves an A4 landscape PDF.
export default function DownloadCertificateButton({
  data,
  label = "Download PDF",
}: {
  data: CertificateDisplayData;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDownload() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await exportCertificatePdf(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate PDF.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-end gap-1 print:hidden">
      <GlowButton
        type="button"
        variant="primary"
        size="sm"
        disabled={busy}
        onClick={handleDownload}
      >
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span>{busy ? "Preparing PDF..." : label}</span>
      </GlowButton>
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
}
