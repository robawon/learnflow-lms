"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { apiFetch } from "@/lib/api/client";

export type DashboardRole = "student" | "instructor" | "admin";

const BACKOFF_MS = [5000, 10000, 30000, 60000];

// Parses "Reason|Address" formatted errors from apiFetch.
function parseApiError(err: unknown): { reason: string; address: string | null } {
  const raw = err instanceof Error ? err.message : "Cannot reach the API";
  const [reason, address] = raw.split("|");
  return { reason: reason || "Cannot reach the API", address: address ?? null };
}

// Hook that fetches live dashboard summary, subscribes to Supabase Realtime,
// backs off retries (5s, 10s, 30s, 60s), and only surfaces the error banner after 3 consecutive failures.
export function useLiveDashboard<T>(role: DashboardRole) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ reason: string; address: string | null } | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  const failuresRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchSummary = useCallback(async () => {
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        failuresRef.current += 1;
        if (failuresRef.current >= 3) {
          setError({ reason: "Please log in again", address: "/api/v1/dashboard/" + role });
        }
        setLoading(false);
        return false;
      }

      const result = await apiFetch<T>(`/dashboard/${role}`, {
        token: session.access_token,
      });

      failuresRef.current = 0;
      setData(result);
      setError(null);
      setLoading(false);
      return true;
    } catch (err) {
      failuresRef.current += 1;
      if (failuresRef.current >= 3) {
        setError(parseApiError(err));
      }
      setLoading(false);
      return false;
    }
  }, [role]);

  // Schedules the next poll or backoff retry, paused when tab is hidden.
  const scheduleNext = useCallback(
    (ok: boolean) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (document.hidden) return;

      const delay = ok
        ? 30000
        : BACKOFF_MS[Math.min(failuresRef.current - 1, BACKOFF_MS.length - 1)] ?? 60000;

      timerRef.current = setTimeout(async () => {
        const success = await fetchSummary();
        scheduleNext(success);
      }, delay);
    },
    [fetchSummary]
  );

  // Initial fetch + visibilitychange & online listeners
  useEffect(() => {
    let active = true;

    const run = async () => {
      const ok = await fetchSummary();
      if (active) scheduleNext(ok);
    };
    run();

    const handleResume = () => {
      if (!document.hidden) {
        run();
      } else if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("online", handleResume);

    return () => {
      active = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("online", handleResume);
    };
  }, [fetchSummary, scheduleNext]);

  // 1-second tick for live countdowns
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Supabase Realtime subscription (tracks connection status separately from fetch errors)
  useEffect(() => {
    const supabase = createClient();
    const tables =
      role === "student"
        ? ["assignments", "submissions", "enrollments", "study_sessions", "lesson_progress"]
        : role === "instructor"
        ? ["assignments", "submissions", "enrollments", "courses"]
        : ["profiles", "courses", "enrollments", "submissions", "study_sessions"];

    const channel = supabase.channel(`live-dashboard-${role}`);
    tables.forEach((table) => {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        fetchSummary();
      });
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setRealtimeConnected(true);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setRealtimeConnected(false);
      }
    });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [role, fetchSummary]);

  return { data, loading, error, realtimeConnected, now, refresh: fetchSummary };
}

// Formats a target ISO timestamp into a live countdown string (e.g. "1d 4h 12m").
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
