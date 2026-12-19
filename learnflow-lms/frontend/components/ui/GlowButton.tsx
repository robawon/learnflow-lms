"use client";

import React, { useRef } from "react";

export interface GlowButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "traffic" | "accent" | "ghost";
  size?: "sm" | "md" | "lg";
  children: React.ReactNode;
}

// GlowButton: Cursor-following radial light pill button synced with semantic light (cobalt) and dark (white/sky) tokens.
export default function GlowButton({
  variant = "primary",
  size = "md",
  children,
  className = "",
  onPointerMove,
  ...props
}: GlowButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Updates CSS pointer coordinates for the subtle hover highlight.
  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      buttonRef.current.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      buttonRef.current.style.setProperty("--my", `${e.clientY - rect.top}px`);
    }
    if (onPointerMove) onPointerMove(e);
  };

  const sizeClasses = {
    sm: "px-4 py-1.5 text-xs",
    md: "px-5 py-2.5 text-sm",
    lg: "px-7 py-3.5 text-sm font-semibold",
  }[size];

  const variantStyles = {
    primary: "bg-cta text-cta-fg border-transparent hover:bg-cta-hover shadow-sm hover:shadow-glow",
    accent: "bg-accent text-accent-fg border-transparent hover:bg-accent-hover shadow-sm hover:shadow-glow-accent",
    traffic: "bg-[#121622] text-white border-amber-500/50 shadow-glow-traffic ring-1 ring-amber-400/40",
    ghost: "bg-surface text-main border-border hover:border-primary/50 hover:bg-surface-2",
  }[variant];

  const glowGradients = {
    primary:
      "radial-gradient(circle 80px at var(--mx, 50%) var(--my, 50%), rgb(var(--color-primary) / 0.24), transparent 80%)",
    accent:
      "radial-gradient(circle 85px at var(--mx, 50%) var(--my, 50%), rgba(255, 255, 255, 0.24), transparent 80%)",
    traffic:
      "radial-gradient(circle 90px at var(--mx, 50%) var(--my, 50%), rgba(245, 158, 11, 0.35), transparent 75%)",
    ghost:
      "radial-gradient(circle 70px at var(--mx, 50%) var(--my, 50%), rgb(var(--color-primary) / 0.14), transparent 80%)",
  }[variant];

  return (
    <button
      ref={buttonRef}
      onPointerMove={handlePointerMove}
      className={`group relative inline-flex items-center justify-center gap-2 whitespace-nowrap overflow-hidden rounded-full border font-semibold transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-50 disabled:pointer-events-none ${sizeClasses} ${variantStyles} ${className}`}
      {...props}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: glowGradients }}
      />
      <span className="relative z-10 flex items-center gap-2">{children}</span>
    </button>
  );
}
