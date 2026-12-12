"use client";

import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import GlowCard from "@/components/ui/GlowCard";
import GlowButton from "@/components/ui/GlowButton";
import { createClient } from "@/lib/supabase/client";
import { apiFetch, getApiBase } from "@/lib/api/client";

interface CheckResult {
  status: "ok" | "error";
  detail: string;
  ms?: number;
}

// Admin-only diagnostics page: checks API base, /health timing, session token, role, and dashboard RPCs.
export default function AdminDiagnosticsPage() {
  const [apiBase, setApiBase] = useState("");
  const [hasToken, setHasToken] = useState<boolean | null>(null);
  const [role, setRole] = useState<string>("checking...");
  const [health, setHealth] = useState<CheckResult | null>(null);
  const [dashboards, setDashboards] = useState<Record<string, CheckResult>>({});
  const [running, setRunning] = useState(false);

  const runDiagnostics = useCallback(async () => {
    setRunning(true);
    setApiBase(`${window.location.origin}${getApiBase()}`);

    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const token = session?.access_token ?? null;
    setHasToken(!!token);

    if (session?.user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .single();
      setRole(profile?.role ?? "unknown");
    } else {
      setRole("none");
    }

    // Check GET /api/v1/health
    const t0 = performance.now();
    try {
      const h = await apiFetch<{ status: string }>("/health");
      setHealth({
        status: "ok",
        detail: h.status || "ok",
        ms: Math.round(performance.now() - t0),
      });
    } catch (err) {
      setHealth({
        status: "error",
        detail: err instanceof Error ? err.message.split("|")[0] : "Failed",
        ms: Math.round(performance.now() - t0),
      });
    }

    // Check each dashboard RPC endpoint
    const results: Record<string, CheckResult> = {};
    for (const r of ["student", "instructor", "admin"]) {
      const start = performance.now();
      try {
        await apiFetch(`/dashboard/${r}`, { token });
        results[r] = { status: "ok", detail: "ok", ms: Math.round(performance.now() - start) };
      } catch (err) {
        results[r] = {
          status: "error",
          detail: err instanceof Error ? err.message.split("|")[0] : "Failed",
          ms: Math.round(performance.now() - start),
        };
      }
    }
    setDashboards(results);
    setRunning(false);
  }, []);

  useEffect(() => {
    runDiagnostics();
  }, [runDiagnostics]);

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="System Diagnostics"
        subtitle="Verify same-origin API proxy, health check latency, session token, and dashboard RPCs."
        action={
          <GlowButton variant="primary" size="sm" onClick={runDiagnostics} disabled={running}>
            {running ? "Running..." : "Re-run Checks"}
          </GlowButton>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <GlowCard>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Browser API Base</p>
          <p className="mt-2 break-all font-mono text-sm font-bold text-main">{apiBase || "..."}</p>
        </GlowCard>

        <GlowCard>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Session Token</p>
          <p className={`mt-2 font-serif text-xl font-bold ${hasToken ? "text-success" : "text-danger"}`}>
            {hasToken === null ? "Checking..." : hasToken ? "Present" : "Missing"}
          </p>
          <p className="mt-1 text-xs text-muted">Role: {role}</p>
        </GlowCard>

        <GlowCard>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">GET /api/v1/health</p>
          <p className={`mt-2 font-serif text-xl font-bold ${health?.status === "ok" ? "text-success" : "text-danger"}`}>
            {health ? `${health.detail} (${health.ms} ms)` : "Checking..."}
          </p>
        </GlowCard>
      </div>

      <GlowCard className="space-y-3">
        <h2 className="font-serif text-lg font-bold text-main">Dashboard RPC Endpoints</h2>
        <div className="divide-y divide-border">
          {["student", "instructor", "admin"].map((r) => {
            const res = dashboards[r];
            return (
              <div key={r} className="flex items-center justify-between py-3 text-sm">
                <span className="font-mono font-semibold text-main">/api/v1/dashboard/{r}</span>
                {res ? (
                  <span className={res.status === "ok" ? "text-success font-semibold" : "text-danger font-semibold"}>
                    {res.detail} ({res.ms} ms)
                  </span>
                ) : (
                  <span className="text-muted">Checking...</span>
                )}
              </div>
            );
          })}
        </div>
      </GlowCard>
    </div>
  );
}
