import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import PrintButton from "@/components/lms/PrintButton";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Certificate } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Printable formal Certificate view with public verification code.
export default async function StudentCertificateDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let cert: Certificate;
  try {
    cert = await serverApiFetch<Certificate>(`/certificates/${params.id}`, { token });
  } catch {
    notFound();
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/student/certificates"
          className="text-sm font-semibold text-muted hover:text-main"
        >
          &larr; Back to My Certificates
        </Link>
        <div className="flex items-center gap-2">
          <Link href={`/verify/${cert.code}`} className="btn-ghost text-sm">
            Public verification page
          </Link>
          <PrintButton />
        </div>
      </div>

      {/* Certificate Canvas */}
      <div className="rounded-3xl border-4 border-double border-accent/60 bg-surface p-8 sm:p-14 text-center shadow-lg space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-accent">
            LearnFlow Academy &middot; Certificate of Completion
          </p>
          <h1 className="font-serif text-3xl sm:text-5xl font-extrabold text-main">
            Certificate of Achievement
          </h1>
        </div>

        <p className="text-sm text-muted">This certifies that</p>

        <p className="font-serif text-2xl sm:text-4xl font-bold text-primary">
          {cert.profiles?.full_name ?? "LearnFlow Student"}
        </p>

        <p className="text-sm text-muted max-w-xl mx-auto">
          has successfully completed all required lessons and passed all required assessments for
        </p>

        <p className="font-serif text-xl sm:text-2xl font-bold text-main">
          {cert.courses?.title ?? "LearnFlow Course"}
        </p>

        <div className="grid gap-6 pt-8 sm:grid-cols-3 border-t border-border/60 text-sm">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted">Instructor</p>
            <p className="font-semibold text-main mt-1">
              {cert.courses?.profiles?.full_name ?? "LearnFlow Faculty"}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted">Date Issued</p>
            <p className="font-semibold text-main mt-1">{formatDateTime(cert.issued_at)}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted">Verification Code</p>
            <p className="font-mono font-bold text-primary mt-1">{cert.code}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
