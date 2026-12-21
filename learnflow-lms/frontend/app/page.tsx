import Link from "next/link";
import PublicNav from "@/components/ui/PublicNav";
import HeroBlueprint from "@/components/ui/HeroBlueprint";
import GlowButton from "@/components/ui/GlowButton";
import GlowCard from "@/components/ui/GlowCard";
import { CountUp } from "@/components/ui/Motion";

// Curated platform capabilities
const FEATURES = [
  {
    icon: (
      <svg className="h-6 w-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
    title: "Modular Courses & Lessons",
    text: "Follow structured curricula with downloadable attachments, lesson progress tracking, and milestone checkpoints.",
  },
  {
    icon: (
      <svg className="h-6 w-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
      </svg>
    ),
    title: "Assignments & Feedback",
    text: "Submit work directly with secure file uploads, receive instructor grades, and review feedback in one place.",
  },
  {
    icon: (
      <svg className="h-6 w-6 text-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    title: "Built-in Study Planner",
    text: "Turn upcoming deadlines into focused Pomodoro and spaced-repetition sessions with automatic missed-session recovery.",
  },
];

// Four-step learning workflow aligned with the hero blueprint milestones
const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Plan your week",
    description: "Pick your courses and map study sessions around assignments, quizzes, and real deadlines.",
  },
  {
    step: "02",
    title: "Stay in deep focus",
    description: "Open a live focus room with built-in timers, notes, and course materials side by side.",
  },
  {
    step: "03",
    title: "Learn & collaborate",
    description: "Complete lessons, join peer study groups, and track quiz mastery as you progress.",
  },
  {
    step: "04",
    title: "Finish stronger",
    description: "Submit work on time and earn verifiable certificates when you complete every requirement.",
  },
];

// Public landing page matching the approved Light (warm paper + cobalt/amber) and Dark (midnight navy + sky/lime) mockups.
export default function Home() {
  return (
    <div className="min-h-screen bg-bg text-main">
      <PublicNav />

      {/* Hero Section */}
      <section className="relative overflow-hidden mesh-gradient-hero pb-20 pt-10 lg:pb-24 lg:pt-16">
        <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16">
          <div className="grid items-center gap-12 lg:grid-cols-12 xl:gap-16">
            {/* Left Column: Clean editorial typography & CTAs */}
            <div className="lg:col-span-6 space-y-6 text-left">
              <p className="inline-flex items-center rounded-full border border-primary/25 bg-primary-subtle px-4 py-1.5 text-xs font-semibold text-primary dark:bg-surface dark:text-main dark:border-border">
                Study planner + courses
              </p>

              <h1 className="font-serif text-5xl sm:text-6xl xl:text-7xl font-bold tracking-tight leading-[1.06] text-main [text-wrap:balance]">
                Study smarter.
                <span className="block text-primary mt-1">Finish stronger.</span>
              </h1>

              <p className="max-w-lg xl:max-w-xl text-base sm:text-lg text-muted leading-relaxed">
                Plan assignments, track deadlines, and stay focused with built-in study sessions, all in one place.
              </p>

              {/* Primary and Secondary CTAs */}
              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link href="/register">
                  <GlowButton variant="primary" size="lg">
                    <span>Start learning free</span>
                    <span aria-hidden="true">&rarr;</span>
                  </GlowButton>
                </Link>
                <Link
                  href="/courses"
                  className="btn-ghost px-7 py-3.5 text-sm font-semibold"
                >
                  Explore courses
                </Link>
              </div>

              <p className="text-xs text-muted">No credit card required</p>

              <div className="border-t border-border/80 pt-5 max-w-md flex flex-wrap items-center gap-2.5 text-sm text-muted">
                <span className="text-focus tracking-wide" aria-label="4.8 out of 5 stars">
                  ★★★★★
                </span>
                <span>Rated 4.8/5 by 2,000+ students</span>
              </div>
            </div>

            {/* Right Column: Blueprint Open-Book Visual */}
            <div className="lg:col-span-6 flex justify-center lg:justify-end">
              <HeroBlueprint />
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="border-y border-border bg-surface py-10">
        <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16">
          <div className="grid grid-cols-2 gap-6 md:grid-cols-4 text-center">
            <div className="p-3">
              <p className="font-serif text-3xl sm:text-4xl font-bold text-primary tabular-nums">
                <CountUp value={99} suffix="%" />
              </p>
              <p className="mt-1 text-xs sm:text-sm text-muted">On-time assignment completion</p>
            </div>
            <div className="p-3">
              <p className="font-serif text-3xl sm:text-4xl font-bold text-main tabular-nums">
                <CountUp value={250} suffix="+" />
              </p>
              <p className="mt-1 text-xs sm:text-sm text-muted">Structured lessons &amp; quizzes</p>
            </div>
            <div className="p-3">
              <p className="font-serif text-3xl sm:text-4xl font-bold text-success tabular-nums">
                <CountUp value={4} duration={800} suffix="x" />
              </p>
              <p className="mt-1 text-xs sm:text-sm text-muted">Higher study consistency</p>
            </div>
            <div className="p-3">
              <p className="font-serif text-3xl sm:text-4xl font-bold text-primary tabular-nums">
                <CountUp value={12500} suffix="+" />
              </p>
              <p className="mt-1 text-xs sm:text-sm text-muted">Focused minutes logged</p>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-20 bg-bg">
        <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-main [text-wrap:balance]">
              Everything you need to master your studies
            </h2>
            <p className="mt-3 text-base text-muted">
              Courses, assignments, groups, and focused study blocks working together without clutter.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3 lg:gap-8">
            {FEATURES.map((f, i) => (
              <GlowCard key={f.title} glowColor={i === 2 ? "brown" : "blue"}>
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-2 border border-border">
                  {f.icon}
                </div>
                <h3 className="font-serif text-xl font-bold text-main">{f.title}</h3>
                <p className="mt-2.5 text-sm text-muted leading-relaxed">{f.text}</p>
              </GlowCard>
            ))}
          </div>
        </div>
      </section>

      {/* How LearnFlow Works */}
      <section className="border-t border-border bg-surface py-20">
        <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16">
          <div className="text-center max-w-xl mx-auto mb-14">
            <h2 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-main">
              How LearnFlow works
            </h2>
            <p className="mt-2 text-sm text-muted">
              Four clear stages from your first study plan to course completion.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {HOW_IT_WORKS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-border bg-bg p-6 text-left transition hover:border-primary/40"
              >
                <span className="font-mono text-xs font-semibold tracking-wider text-primary">
                  {item.step}
                </span>
                <h3 className="mt-3 font-serif text-lg font-bold text-main">{item.title}</h3>
                <p className="mt-2 text-sm text-muted leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>

          <div className="mt-14 text-center">
            <Link href="/register">
              <GlowButton variant="primary" size="lg">
                <span>Start learning free</span>
                <span aria-hidden="true">&rarr;</span>
              </GlowButton>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-bg py-10 text-xs text-muted">
        <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} LearnFlow. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/courses" className="hover:text-main transition">Courses</Link>
            <Link href="/verify" className="hover:text-main transition">Certificates</Link>
            <Link href="/login" className="hover:text-main transition">Sign in</Link>
            <Link href="/register" className="hover:text-main transition">Get started</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
