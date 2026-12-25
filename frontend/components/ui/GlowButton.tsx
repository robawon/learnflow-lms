"use client";

import React, { useRef } from "react";

export interface GlowButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "traffic" | "accent" | "ghost";
  size?: "sm" | "md" | "lg";
  children: React.ReactNode;
}

// GlowButton: Pill button with a luminous traveling border arc, subtle outer bloom,
// internal starlight shimmer, and cursor-following spotlight using LearnFlow semantic color tokens.
export default function GlowButton({
  variant = "primary",
  size = "md",
  children,
  className = "",
  onPointerMove,
  ...props
}: GlowButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Updates cursor spotlight coordinates and border beam angle relative to button center.
  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = buttonRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const angle = (Math.atan2(y - rect.height / 2, x - rect.width / 2) * 180) / Math.PI + 90;
      el.style.setProperty("--mx", `${x}px`);
      el.style.setProperty("--my", `${y}px`);
      el.style.setProperty("--magic-angle", `${angle}deg`);
    }
    if (onPointerMove) onPointerMove(e);
  };

  const sizeClasses = {
    sm: "px-4 py-1.5 text-xs",
    md: "px-5 py-2.5 text-sm",
    lg: "px-7 py-3.5 text-sm font-semibold",
  }[size];

  const variantStyles = {
    primary: "bg-cta text-cta-fg border-transparent hover:bg-cta-hover shadow-sm",
    accent: "bg-accent text-accent-fg border-transparent hover:bg-accent-hover shadow-sm",
    traffic: "bg-[#121622] text-white border-amber-500/50 shadow-glow-traffic ring-1 ring-amber-400/40",
    ghost: "bg-surface text-main border-border hover:border-primary/50 hover:bg-surface-2",
  }[variant];

  const variantClass = {
    primary: "magic-btn magic-btn-primary",
    accent: "magic-btn magic-btn-accent",
    traffic: "magic-btn magic-btn-accent",
    ghost: "magic-btn magic-btn-ghost",
  }[variant];

  return (
    <button
      ref={buttonRef}
      data-magic-btn="true"
      onPointerMove={handlePointerMove}
      className={`${variantClass} group inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full border font-semibold transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-50 disabled:pointer-events-none ${sizeClasses} ${variantStyles} ${className}`}
      {...props}
    >
      <span className="relative z-10 flex items-center gap-2">{children}</span>
    </button>
  );
}
