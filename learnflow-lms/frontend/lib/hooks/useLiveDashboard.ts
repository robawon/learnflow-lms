"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { apiFetch } from "@/lib/api/client";

export type DashboardRole = "student" | "instructor" | "admin";

// Hook that fetches live dashboard summary from the backend API,
// subscribes to Supabase Realtime postgres_changes, and falls back to 30s polling (paused when hidden).
export function useLiveDashboard<T>(role: DashboardRole, initialData: T | null = null) {
  const [data, setData] = useState<T | null>(initialData);
  const [loading, setLoading] = useState(initialData === null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const hasDataRef = useRef(initialData !== null);

  const fetchSummary = useCallback(async () => {
    try {
      let token: string | null = null;
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        token = session?.access_token ?? null;
      } catch {
        token = null;
      }

      const result = await apiFetch<T>(`/dashboard/${role}`, { token });
      hasDataRef.current = true;
      setData(result);
      setError(null);
    } catch (err) {
      if (!hasDataRef.current) {
        setError(err instanceof Error ? err.message : "Failed to load live dashboard");
      }
    } finally {
      setLoading(false);
    }
  }, [role]);

  // Initial fetch (if no SSR data) + 30s fallback polling (paused when tab is hidden)
  useEffect(() => {
    if (initialData === null) {
      fetchSummary();
    }
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchSummary();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchSummary, initialData]);

  // 1-second tick for live countdowns
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Supabase Realtime subscription
  useEffect(() => {
    try {
      const supabase = createClient();
      const tables =
        role === "student"
          ? ["assignments", "submissions", "enrollments", "study_sessions", "lesson_progress"]
          : role === "instructor"
          ? ["assignments", "submissions", "enrollments", "courses"]
          : ["profiles", "courses", "enrollments", "submissions", "study_sessions"];

      const channel = supabase.channel(`live-dashboard-${role}`);
      tables.forEach((table) => {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          () => {
            fetchSummary();
          }
        );
      });
      channel.subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } catch {
      return undefined;
    }
  }, [role, fetchSummary]);

  return { data, loading, error, now, refresh: fetchSummary };
}

// Formats a target ISO timestamp into a live countdown string (e.g. "1d 4h 12m 05s").
export function formatCountdown(targetIso: string, nowMs: number): string {
  const diff = Math.max(0, new Date(targetIso).getTime() - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${String(secs).padStart(2, "0")}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}
