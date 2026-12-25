"use client";

import React from "react";
import Link from "next/link";
import { CountUp } from "@/components/ui/Motion";

// Circular top-right arrow badge inspired by the bento KPI cards.
function ArrowCircle({ featured }: { featured?: boolean }) {
  return (
    <span
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
        featured
          ? "bg-white text-primary dark:bg-bg dark:text-primary"
          : "border border-border bg-surface text-main group-hover:border-primary/40 group-hover:text-primary"
      }`}
      aria-hidden="true"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M9 7h8v8" />
      </svg>
    </span>
  );
}

// Bento KPI card using existing LearnFlow primary/surface tokens (zero new colors).
export function BentoKpiCard({
  label,
  value,
  valueNode,
  caption,
  badgeText,
  featured = false,
  href,
}: {
  label: string;
  value?: number;
  valueNode?: React.ReactNode;
  caption?: string;
  badgeText?: string;
  featured?: boolean;
  href?: string;
}) {
  const cardClasses = featured
    ? "group relative flex h-full flex-col justify-between overflow-hidden rounded-[24px] bg-gradient-to-br from-primary to-primary-hover p-5 sm:p-6 text-white dark:text-bg shadow-glow transition-all duration-200 hover:-translate-y-0.5"
    : "group relative flex h-full flex-col justify-between overflow-hidden rounded-[24px] border border-border bg-surface p-5 sm:p-6 text-main shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-card";

  const content = (
    <div className={cardClasses}>
      {featured && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -bottom-10 h-36 w-36 rounded-full bg-white/15 blur-2xl dark:bg-bg/20"
        />
      )}
      <div className="relative z-10 flex items-start justify-between gap-3">
        <p
          className={`text-sm font-semibold ${
            featured ? "text-white/90 dark:text-bg/90" : "text-main"
          }`}
        >
          {label}
        </p>
        <ArrowCircle featured={featured} />
      </div>

      <div className="relative z-10 mt-4">
        {valueNode !== undefined ? (
          <div className="font-sans text-3xl sm:text-4xl font-bold tracking-tight tabular-nums">
            {valueNode}
          </div>
        ) : (
          <p className="font-sans text-4xl sm:text-[42px] leading-none font-bold tracking-tight tabular-nums">
            <CountUp value={value ?? 0} />
          </p>
        )}
      </div>

      {(caption || badgeText) && (
        <div
          className={`relative z-10 mt-4 flex flex-wrap items-center gap-2 text-xs ${
            featured ? "text-white/85 dark:text-bg/85" : "text-muted"
          }`}
        >
          {badgeText && (
            <span
              className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                featured
                  ? "bg-white/20 text-white dark:bg-bg/20 dark:text-bg"
                  : "border border-border bg-surface-2 text-main"
              }`}
            >
              {badgeText}
            </span>
          )}
          {caption && <span className="truncate">{caption}</span>}
        </div>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block h-full focus-visible:outline-none">
        {content}
      </Link>
    );
  }
  return content;
}

export interface BentoBarItem {
  label: string;
  value: number;
  highlight?: "primary" | "dark" | "focus" | "hatch";
}

// Rounded pill-bar analytics chart with diagonal hatch inactive bars using existing palette tokens.
export function BentoBarChart({
  title,
  subtitle,
  items,
  unit = "",
}: {
  title: string;
  subtitle?: string;
  items: BentoBarItem[];
  unit?: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="flex h-full flex-col justify-between rounded-[24px] border border-border bg-surface p-5 sm:p-6 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-sans text-base font-bold text-main">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
      </div>

      <div className="mt-6 flex h-44 items-end justify-between gap-2.5 sm:gap-4 px-1">
        {items.map((item, idx) => {
          const pct = item.value > 0 ? Math.max(22, Math.round((item.value / maxVal) * 100)) : 32;
          const styleType =
            item.value === 0
              ? "hatch"
              : item.highlight ?? (idx % 3 === 1 ? "primary" : idx % 3 === 2 ? "focus" : "dark");

          const barClass =
            styleType === "hatch"
              ? "bento-hatch border border-border/80"
              : styleType === "primary"
              ? "bg-primary"
              : styleType === "focus"
              ? "bg-focus"
              : "bg-primary-hover";

          return (
            <div key={`${item.label}-${idx}`} className="group flex flex-1 flex-col items-center gap-2 h-full justify-end min-w-0">
              <span className="text-[10px] font-semibold text-muted tabular-nums opacity-80 group-hover:opacity-100 group-hover:text-main transition">
                {item.value}
                {unit}
              </span>
              <div
                className={`w-full max-w-[44px] rounded-full transition-all duration-300 group-hover:opacity-90 ${barClass}`}
                style={{ height: `${pct}%` }}
                title={`${item.label}: ${item.value}${unit}`}
              />
              <span className="truncate max-w-full text-xs font-medium text-muted">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Semicircle progress gauge inspired by the Donezo Project Progress card, colored strictly via existing tokens.
export function BentoSemiGauge({
  title,
  percentage,
  centerLabel,
  segments,
}: {
  title: string;
  percentage: number;
  centerLabel: string;
  segments: Array<{ label: string; value: number; tone: "primary" | "dark" | "hatch" }>;
}) {
  const clamped = Math.min(100, Math.max(0, Math.round(percentage)));
  const r = 74;
  const halfCirc = Math.PI * r;
  const primaryLen = (clamped / 100) * halfCirc;
  const restOffset = primaryLen;

  return (
    <div className="flex h-full flex-col justify-between rounded-[24px] border border-border bg-surface p-5 sm:p-6 shadow-sm">
      <h3 className="font-sans text-base font-bold text-main">{title}</h3>

      <div className="relative mx-auto mt-3 flex w-full max-w-[240px] flex-col items-center">
        <svg viewBox="0 0 200 116" className="w-full overflow-visible" aria-label={`${clamped}% ${centerLabel}`}>
          <defs>
            <pattern id="bento-arc-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="rgb(var(--color-muted) / 0.35)" strokeWidth="3" />
            </pattern>
          </defs>
          {/* Remaining hatched semicircle */}
          <path
            d="M 26 100 A 74 74 0 0 1 174 100"
            fill="none"
            stroke="url(#bento-arc-hatch)"
            strokeWidth="24"
            strokeLinecap="round"
          />
          {/* Active filled arc */}
          {clamped > 0 && (
            <path
              d="M 26 100 A 74 74 0 0 1 174 100"
              fill="none"
              stroke="rgb(var(--color-primary))"
              strokeWidth="24"
              strokeLinecap="round"
              strokeDasharray={`${primaryLen} ${halfCirc}`}
              className="transition-all duration-700 ease-out"
            />
          )}
          {/* Subtle focus cap dot at arc tip */}
          {clamped > 0 && clamped < 100 && (
            <circle
              cx={100 - r * Math.cos((Math.PI * clamped) / 100)}
              cy={100 - r * Math.sin((Math.PI * clamped) / 100)}
              r="6"
              fill="rgb(var(--color-focus))"
              data-offset={restOffset}
            />
          )}
        </svg>
        <div className="pointer-events-none absolute bottom-2 text-center">
          <p className="font-sans text-4xl font-bold tracking-tight text-main tabular-nums leading-none">
            {clamped}%
          </p>
          <p className="mt-1 text-xs font-medium text-muted">{centerLabel}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted">
        {segments.map((seg) => (
          <span key={seg.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                seg.tone === "primary"
                  ? "bg-primary"
                  : seg.tone === "dark"
                  ? "bg-primary-hover"
                  : "bento-hatch border border-border"
              }`}
            />
            <span className="font-medium text-main">{seg.label}</span>
            <span className="tabular-nums">({seg.value})</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// High-contrast compact highlight/timer card inspired by the bottom-right Donezo Time Tracker tile.
export function BentoFocusCard({
  label,
  value,
  sublabel,
  actionHref,
  actionLabel,
}: {
  label: string;
  value: string;
  sublabel: string;
  actionHref: string;
  actionLabel: string;
}) {
  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-[24px] bg-gradient-to-br from-primary-hover via-primary to-primary-hover p-5 sm:p-6 text-white dark:from-surface-2 dark:via-surface dark:to-bg dark:border dark:border-primary/25 dark:text-main shadow-card">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-white/15 blur-2xl dark:bg-primary/20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-8 -bottom-8 h-28 w-28 rounded-full bg-focus/25 blur-2xl"
      />
      <div className="relative z-10">
        <p className="text-xs font-semibold text-white/80 dark:text-muted">{label}</p>
        <p className="mt-3 font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums">
          {value}
        </p>
        <p className="mt-1.5 text-xs text-white/80 dark:text-muted">{sublabel}</p>
      </div>
      <div className="relative z-10 mt-5">
        <Link
          href={actionHref}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-semibold text-primary shadow-sm transition hover:bg-white/90 dark:bg-cta dark:text-cta-fg dark:hover:bg-cta-hover"
        >
          <span>{actionLabel}</span>
          <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>
    </div>
  );
}
