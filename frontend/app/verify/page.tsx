import { redirect } from "next/navigation";
import PublicNav from "@/components/ui/PublicNav";

// Public certificate lookup page: redirects any entered verification code to /verify/[code].
export default async function CertificateLookupPage({
  searchParams,
}: {
  searchParams?: { code?: string };
}) {
  const code = searchParams?.code?.trim();
  if (code) {
    redirect(`/verify/${encodeURIComponent(code.toUpperCase())}`);
  }

  return (
    <div className="min-h-screen bg-bg text-main">
      <PublicNav />

      <main className="mx-auto max-w-xl px-4 py-14">
        <div className="card space-y-5">
          <div>
            <span className="inline-block rounded-full bg-accent-subtle px-3 py-1 text-xs font-bold uppercase tracking-wider text-accent">
              Credential Check
            </span>
            <h1 className="mt-3 font-serif text-3xl font-bold text-main">Verify a Certificate</h1>
            <p className="mt-1.5 text-sm text-muted">
              Enter a LearnFlow certificate verification code (e.g. LF-1A2B3C4D5E) to confirm its authenticity.
            </p>
          </div>

          <form method="get" className="space-y-3">
            <input
              name="code"
              required
              placeholder="LF-XXXXXXXXXX"
              className="input font-mono uppercase"
            />
            <button type="submit" className="btn w-full">
              Verify Certificate &rarr;
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
