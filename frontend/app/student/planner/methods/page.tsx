import Link from "next/link";
import { redirect } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { StudyMethod } from "@/lib/types";
import SuggesterForm from "@/modules/planner/components/SuggesterForm";

// Study methods page: interactive method finder backed by Express POST /suggest
// and the full catalog of study methods fetched from GET /study-methods.
export default async function MethodsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const { data: methods } = await serverApiFetchPaginated<StudyMethod>(
    "/study-methods?page=1&pageSize=50",
    { token }
  );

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
