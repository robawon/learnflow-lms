import Link from "next/link";

// LearnFlow brand mark matching the crisp outlined cobalt/sky graduation-cap icon from the design mockups.
export default function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 transition focus-visible:outline-none"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-primary bg-primary/10 dark:bg-primary/15 text-primary transition-transform duration-200 group-hover:scale-105">
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 3L2 8.5L12 14L22 8.5L12 3Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M6 10.7V17C6 18.5 8.7 20 12 20C15.3 20 18 18.5 18 17V10.7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M22 8.5V14"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {!compact && (
        <span className="font-serif text-xl font-bold tracking-tight text-main">
          LearnFlow
        </span>
      )}
    </Link>
  );
}
