import Link from "next/link";
import { redirect } from "next/navigation";
import DownloadCertificateButton from "@/components/lms/DownloadCertificateButton";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetch, serverApiFetchPaginated } from "@/lib/api/server";
import type { Certificate, Profile } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

// Student Certificates wallet: lists verified course completion certificates earned by the student.
export default async function StudentCertificatesPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const [{ data: certificates }, profile] = await Promise.all([
    serverApiFetchPaginated<Certificate>("/me/certificates?page=1&pageSize=50", { token }),
    serverApiFetch<Profile>("/me", { token }).catch(() => null),
  ]);

  return (
    <div className="space-y-6 animate-fade-in-up w-full">
      <PageHeader
        title="My Certificates"
        subtitle="Verified credentials earned by completing required lessons and passing course quizzes."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {certificates.map((cert) => {
          const displayData = {
            studentName: cert.profiles?.full_name ?? profile?.full_name ?? "LearnFlow Student",
            courseTitle: cert.courses?.title ?? "Course Completion",
            instructorName: cert.courses?.profiles?.full_name ?? "LearnFlow Faculty",
            issuedAt: cert.issued_at,
            code: cert.code,
          };

          return (
            <div key={cert.id} className="card flex flex-col justify-between gap-4 border-accent/30">
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                  {cert.courses?.category ?? "Verified Credential"}
                </span>
                <h2 className="font-serif text-xl font-bold text-main">
                  {cert.courses?.title ?? "Course Completion"}
                </h2>
                <p className="text-xs text-muted">
                  Instructor: {cert.courses?.profiles?.full_name ?? "LearnFlow Faculty"}
                </p>
                <p className="text-xs text-muted">Issued {formatDateTime(cert.issued_at)}</p>
                <p className="font-mono text-xs font-semibold text-primary pt-1">
                  Code: {cert.code}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/student/certificates/${cert.id}`} className="btn-ghost text-xs">
                  View Certificate
                </Link>
                <DownloadCertificateButton data={displayData} />
                <Link href={`/verify/${cert.code}`} className="btn-ghost text-xs">
                  Verify link
                </Link>
              </div>
            </div>
          );
        })}

        {certificates.length === 0 && (
          <div className="card sm:col-span-2 text-center py-8 space-y-2">
            <p className="text-muted">You have not claimed any certificates yet.</p>
            <p className="text-xs text-muted">
              Complete all required lessons and pass all course quizzes in an enrolled course, then click &ldquo;Claim Certificate&rdquo;.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
