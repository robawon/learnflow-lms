import Link from "next/link";
import CertificateView from "@/components/lms/CertificateView";
import DownloadCertificateButton from "@/components/lms/DownloadCertificateButton";
import PublicNav from "@/components/ui/PublicNav";
import StatusBadge from "@/components/ui/StatusBadge";
import { serverApiFetch } from "@/lib/api/server";
import type { CertificateVerification } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Public credential verification page: validates any LearnFlow certificate code without requiring login.
export default async function PublicCertificateVerifyPage({
  params,
}: {
  params: { code: string };
}) {
  const code = decodeURIComponent(params.code);
  let result: CertificateVerification = { valid: false };

  try {
    result = await serverApiFetch<CertificateVerification>(
      `/certificates/verify/${encodeURIComponent(code)}`,
      { token: null }
    );
  } catch {
    result = { valid: false };
  }

  const displayData =
    result.valid && result.code
      ? {
          studentName: result.student_name ?? "LearnFlow Student",
          courseTitle: result.course_title ?? "LearnFlow Course",
          instructorName: result.instructor_name ?? "LearnFlow Faculty",
          issuedAt: result.issued_at ?? new Date().toISOString(),
          code: result.code,
        }
      : null;

  return (
    <div className="min-h-screen bg-bg text-main">
      <PublicNav />

      <main className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 py-10 space-y-6">
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-serif text-2xl font-bold text-main">
              Certificate Verification
            </h1>
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={result.valid ? "approved" : "rejected"} />
              {displayData && <DownloadCertificateButton data={displayData} />}
            </div>
          </div>

          {result.valid ? (
            <div className="space-y-4 pt-2 text-sm">
              <p className="text-success font-medium">
                This LearnFlow certificate code is authentic and valid.
              </p>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-2xl border border-border bg-surface-2/60 p-4">
                <div>
                  <dt className="text-xs uppercase tracking-wider text-muted">Recipient</dt>
                  <dd className="font-semibold text-main mt-0.5">{result.student_name}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-muted">Verification Code</dt>
                  <dd className="font-mono font-bold text-primary mt-0.5">{result.code}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-muted">Course</dt>
                  <dd className="font-semibold text-main mt-0.5">{result.course_title}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-muted">Instructor</dt>
                  <dd className="font-semibold text-main mt-0.5">{result.instructor_name}</dd>
                </div>
                {result.issued_at && (
                  <div className="sm:col-span-2 lg:col-span-4">
                    <dt className="text-xs uppercase tracking-wider text-muted">Issued On</dt>
                    <dd className="font-medium text-main mt-0.5">
                      {formatDateTime(result.issued_at)}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          ) : (
            <p className="text-sm text-danger">
              No certificate matches the verification code{" "}
              <span className="font-mono font-semibold">{code}</span>.
            </p>
          )}

          <div className="pt-2">
            <Link href="/courses" className="btn-ghost text-sm">
              Browse LearnFlow Courses &rarr;
            </Link>
          </div>
        </div>

        {displayData && <CertificateView data={displayData} />}
      </main>
    </div>
  );
}
