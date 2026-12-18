"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import GlowButton from "@/components/ui/GlowButton";
import { apiFetch } from "@/lib/api/client";
import type { Certificate } from "@/lib/types";

// Interactive button on a student's course page to check eligibility and claim a verified certificate.
export default function ClaimCertificateButton({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Calls Express POST /courses/:id/certificate and opens the issued certificate.
  async function handleClaim() {
    setBusy(true);
    setError(null);
    try {
      const cert = await apiFetch<Certificate>(`/courses/${courseId}/certificate`, {
        method: "POST",
      });
      router.push(`/student/certificates/${cert.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Requirements are not met yet");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <GlowButton variant="accent" size="sm" onClick={handleClaim} disabled={busy}>
        {busy ? "Checking eligibility..." : "Claim Certificate"}
      </GlowButton>
      {error && <p className="text-xs font-medium text-warning">{error}</p>}
    </div>
  );
}
