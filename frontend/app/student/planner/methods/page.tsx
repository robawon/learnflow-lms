import Link from "next/link";
import { redirect } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import LoadErrorBanner from "@/components/ui/LoadErrorBanner";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { StudyMethod } from "@/lib/types";
import SuggesterForm from "@/modules/planner/components/SuggesterForm";

// Study methods page: interactive method finder backed by Express POST /suggest
// and the full catalog of study methods fetched from GET /study-methods.
export default async function MethodsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let result;
  try {
    result = await serverApiFetchPaginated<StudyMethod>("/study-methods?page=1&pageSize=50", { token });
    if (!Array.isArray(result.data)) throw new Error("Invalid API response");
  } catch (error) {
    console.error("Failed to load study methods", error);
    return (
      <div className="space-y-8">
        <PageHeader title="Study methods" subtitle="Find the right method for your situation, or browse them all." action={<Link href="/student/planner" className="btn-ghost text-sm">&larr; Back to planner</Link>} />
        <SuggesterForm />
        <section className="space-y-3">
          <h2 className="font-serif text-xl font-bold text-main">All methods</h2>
          <LoadErrorBanner resource="study methods" />
        </section>
      </div>
    );
  }
  const { data: methods } = result;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Study methods"
        subtitle="Find the right method for your situation, or browse them all."
        action={
          <Link href="/student/planner" className="btn-ghost text-sm">
            &larr; Back to planner
          </Link>
        }
      />

      <SuggesterForm />

      <section className="space-y-3">
        <h2 className="font-serif text-xl font-bold text-main">All methods</h2>
        {methods.length === 0 && (
          <p className="text-muted">No study methods are available yet.</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {methods.map((m) => (
            <div key={m.id} className="card space-y-2">
              <h3 className="font-serif text-lg font-bold text-main">{m.name}</h3>
                            <p className="text-sm font-semibold text-primary">
                                 {m.rating_count
                  ? `★ ${m.avg_rating} (${m.rating_count} ${m.rating_count === 1 ? "rating" : "ratings"})`
                  : "No ratings yet"}
              </p>
              <p className="text-sm text-muted">{m.description}</p>
              <p className="pt-1 text-xs font-semibold uppercase tracking-wide text-primary">Best for</p>
              <p className="text-sm text-main">{m.best_for}</p>
              <ol className="list-decimal pl-5 text-sm text-muted space-y-1">
                {m.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
