"use client";

import React, { useRef } from "react";

export interface GlowCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  glowColor?: "blue" | "brown" | "subtle";
}

// GlowCard: Interactive card surface with hairline border and subtle semantic cursor glow in both light and dark modes.
export default function GlowCard({
  children,
  className = "",
  glowColor = "blue",
  onPointerMove,
  ...props
}: GlowCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  // Updates CSS pointer coordinates for the subtle hover highlight.
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      cardRef.current.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      cardRef.current.style.setProperty("--my", `${e.clientY - rect.top}px`);
    }
    if (onPointerMove) onPointerMove(e);
  };

  const glowStyle = {
    blue: "radial-gradient(circle 240px at var(--mx, 50%) var(--my, 50%), rgb(var(--color-primary) / 0.12), transparent 80%)",
    brown: "radial-gradient(circle 240px at var(--mx, 50%) var(--my, 50%), rgb(var(--color-focus) / 0.12), transparent 80%)",
    subtle: "radial-gradient(circle 200px at var(--mx, 50%) var(--my, 50%), rgb(var(--color-primary) / 0.08), transparent 80%)",
  }[glowColor];

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      className={`group relative overflow-hidden rounded-[24px] border border-border bg-surface p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover ${className}`}
      {...props}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: glowStyle }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
