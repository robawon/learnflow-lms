"use client";

import { useEffect } from "react";

const MAGIC_BUTTON_SELECTOR = ".btn, .btn-accent, .btn-ghost, [data-magic-btn]";

// Lightweight global pointer tracker that updates cursor-following glow coordinates
// and border beam angle on pill buttons without triggering React re-renders.
export default function MagicButtonTracker() {
  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let rafId = 0;
    let lastEvent: PointerEvent | null = null;

    const flush = () => {
      rafId = 0;
      const e = lastEvent;
      if (!e || !(e.target instanceof Element)) return;

      const el = e.target.closest(MAGIC_BUTTON_SELECTOR) as HTMLElement | null;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const angle = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;

      el.style.setProperty("--mx", `${x}px`);
      el.style.setProperty("--my", `${y}px`);
      el.style.setProperty("--magic-angle", `${angle}deg`);
    };

    const onPointerMove = (e: PointerEvent) => {
      lastEvent = e;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return null;
}
