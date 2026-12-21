"use client";

// Vector blueprint open-book illustration inspired by the approved Light (cobalt + amber)
// and Dark (midnight navy + sky blue + electric lime) LearnFlow hero mockups.
export default function HeroBlueprint() {
  return (
    <div className="relative mx-auto w-full max-w-[540px] lg:max-w-[620px] xl:max-w-[700px] 2xl:max-w-[760px] select-none py-6 sm:py-8">
      {/* Soft ambient glow behind the open blueprint book */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-6 rounded-full bg-primary/15 blur-3xl dark:bg-primary/25"
      />

      {/* Open Blueprint Book SVG */}
      <svg
        viewBox="0 0 560 400"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="LearnFlow blueprint showing Plan, Focus, Learn, and Finish study milestones"
        className="relative z-10 h-auto w-full overflow-visible drop-shadow-sm"
      >
        <defs>
          <pattern id="lf-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="rgb(var(--color-primary))"
              strokeOpacity="0.16"
              strokeWidth="1"
            />
          </pattern>

          <filter id="lf-beam-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter id="lf-node-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <clipPath id="lf-left-page">
            <path d="M84 98 C140 78, 224 78, 280 108 L280 318 C224 288, 140 288, 84 308 Z" />
          </clipPath>
          <clipPath id="lf-right-page">
            <path d="M280 108 C336 78, 420 78, 476 98 L476 308 C420 288, 336 288, 280 318 Z" />
          </clipPath>
        </defs>

        {/* Book hard cover / bottom spine shadow */}
        <path
          d="M72 308 C136 288, 224 290, 280 330 C336 290, 424 288, 488 308 L480 326 C420 308, 336 312, 280 354 C224 312, 140 308, 80 326 Z"
          fill="rgb(var(--color-primary))"
          className="opacity-95 dark:opacity-75"
        />

        {/* Left & Right blueprint pages */}
        <path
          d="M84 98 C140 78, 224 78, 280 108 L280 318 C224 288, 140 288, 84 308 Z"
          fill="rgb(var(--color-primary) / 0.08)"
          className="dark:fill-[#0e2050]"
        />
        <path
          d="M280 108 C336 78, 420 78, 476 98 L476 308 C420 288, 336 288, 280 318 Z"
          fill="rgb(var(--color-primary) / 0.06)"
          className="dark:fill-[#0b1a44]"
        />

        {/* Subtle blueprint grid lines inside both pages */}
        <rect x="76" y="72" width="212" height="260" fill="url(#lf-grid)" clipPath="url(#lf-left-page)" />
        <rect x="272" y="72" width="212" height="260" fill="url(#lf-grid)" clipPath="url(#lf-right-page)" />

        {/* Page outlines & center spine crease */}
        <path
          d="M84 98 C140 78, 224 78, 280 108 L280 318 C224 288, 140 288, 84 308 Z"
          stroke="rgb(var(--color-primary))"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M280 108 C336 78, 420 78, 476 98 L476 308 C420 288, 336 288, 280 318 Z"
          stroke="rgb(var(--color-primary))"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Stylized curriculum lines on the left page */}
        <rect x="114" y="132" width="112" height="8" rx="4" fill="rgb(var(--color-primary))" fillOpacity="0.28" />
        <rect x="114" y="150" width="90" height="7" rx="3.5" fill="rgb(var(--color-primary))" fillOpacity="0.22" />
        <rect x="114" y="167" width="102" height="7" rx="3.5" fill="rgb(var(--color-primary))" fillOpacity="0.22" />
        <rect x="114" y="184" width="68" height="7" rx="3.5" fill="rgb(var(--color-primary))" fillOpacity="0.18" />

        {/* Rising mastery bars on the right page */}
        <rect x="358" y="254" width="14" height="24" rx="3" fill="rgb(var(--color-primary))" fillOpacity="0.34" />
        <rect x="380" y="242" width="14" height="36" rx="3" fill="rgb(var(--color-primary))" fillOpacity="0.46" />
        <rect x="402" y="230" width="14" height="48" rx="3" fill="rgb(var(--color-primary))" fillOpacity="0.6" />
        <rect x="424" y="218" width="14" height="60" rx="3" fill="rgb(var(--color-primary))" fillOpacity="0.78" />
        <rect x="446" y="198" width="14" height="80" rx="3" fill="rgb(var(--color-focus))" />

        {/* Glowing diagonal progression beam */}
        <line
          x1="78"
          y1="348"
          x2="486"
          y2="78"
          stroke="rgb(var(--color-primary))"
          strokeWidth="6"
          strokeLinecap="round"
          strokeOpacity="0.42"
          filter="url(#lf-beam-glow)"
        />
        <line
          x1="78"
          y1="348"
          x2="486"
          y2="78"
          stroke="rgb(var(--color-primary))"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Milestone 01: PLAN */}
        <g transform="translate(172 285)">
          <circle r="11" fill="rgb(var(--color-surface))" stroke="rgb(var(--color-primary))" strokeWidth="3" />
          <circle r="4.5" fill="rgb(var(--color-surface))" />
        </g>

        {/* Milestone 02: FOCUS (center crosshair reticle + amber/lime glowing target) */}
        <g transform="translate(280 214)">
          <g stroke="rgb(var(--color-focus))" strokeWidth="2.8" strokeLinecap="round" fill="none">
            <path d="M-32 -14 L-32 -32 L-14 -32" />
            <path d="M14 -32 L32 -32 L32 -14" />
            <path d="M32 14 L32 32 L14 32" />
            <path d="M-14 32 L-32 32 L-32 14" />
          </g>
          <circle r="16" fill="rgb(var(--color-focus))" fillOpacity="0.24" filter="url(#lf-node-glow)" />
          <circle r="12" fill="rgb(var(--color-surface))" stroke="rgb(var(--color-focus))" strokeWidth="3" />
          <circle r="7.5" fill="rgb(var(--color-focus))" />
        </g>

        {/* Milestone 03: LEARN */}
        <g transform="translate(388 143)">
          <circle r="11" fill="rgb(var(--color-surface))" stroke="rgb(var(--color-primary))" strokeWidth="3" />
          <circle r="4.5" fill="rgb(var(--color-surface))" />
        </g>

        {/* Milestone 04: FINISH */}
        <g transform="translate(476 85)">
          <circle r="16" fill="rgb(var(--color-primary))" fillOpacity="0.28" filter="url(#lf-node-glow)" />
          <circle r="13" fill="rgb(var(--color-primary))" className="dark:fill-white" />
          <path
            d="M-5.5 0.5 L-1.5 4.5 L6 -4"
            stroke="#ffffff"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="dark:stroke-[#03081a]"
          />
        </g>
      </svg>

      {/* Step Labels positioned around the progression line */}
      <span className="pointer-events-none absolute left-[28%] bottom-[22%] z-20 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider text-main shadow-sm">
        01 PLAN
      </span>
      <span className="pointer-events-none absolute left-[56%] top-[53%] z-20 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider text-main shadow-sm">
        02 FOCUS
      </span>
      <span className="pointer-events-none absolute right-[8%] top-[34%] z-20 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider text-main shadow-sm">
        03 LEARN
      </span>
      <span className="pointer-events-none absolute right-[13%] top-[9%] z-20 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider text-main shadow-sm">
        04 FINISH
      </span>

      {/* Top-Left Floating Milestone Card */}
      <div className="absolute left-0 top-6 z-20 rounded-2xl border border-border bg-surface/95 px-3.5 py-2.5 shadow-card backdrop-blur-md animate-float-slow">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-success-subtle text-success font-bold text-xs">
            ✓
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted leading-tight">Lesson done</p>
            <p className="text-xs font-bold text-main leading-tight mt-0.5">React Fundamentals</p>
          </div>
        </div>
      </div>

      {/* Bottom-Right Floating Focus Session Card */}
      <div className="absolute right-0 bottom-2 z-20 rounded-2xl border border-border bg-surface/95 px-3.5 py-2.5 shadow-card backdrop-blur-md animate-float-delayed">
        <div className="flex items-center gap-3">
          <svg className="h-8 w-8 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
            <circle
              cx="18"
              cy="18"
              r="14"
              fill="none"
              stroke="rgb(var(--color-border))"
              strokeWidth="3.5"
            />
            <circle
              cx="18"
              cy="18"
              r="14"
              fill="none"
              stroke="rgb(var(--color-primary))"
              strokeWidth="3.5"
              strokeDasharray="88"
              strokeDashoffset="22"
              strokeLinecap="round"
            />
          </svg>
          <div>
            <p className="text-[11px] font-medium text-muted leading-tight">Focus session</p>
            <p className="text-xs font-bold text-main leading-tight mt-0.5 tabular-nums">45 min Pomodoro</p>
          </div>
        </div>
      </div>
    </div>
  );
}
