import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import CertificateView from "@/components/lms/CertificateView";
import DownloadCertificateButton from "@/components/lms/DownloadCertificateButton";
import PrintButton from "@/components/lms/PrintButton";
import { getServerAccessToken, serverApiFetch } from "@/lib/api/server";
import type { Certificate } from "@/lib/types";

// Luxury printable & downloadable Certificate view with public verification code.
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

  const displayData = {
    studentName: cert.profiles?.full_name ?? "LearnFlow Student",
    courseTitle: cert.courses?.title ?? "LearnFlow Course",
    instructorName: cert.courses?.profiles?.full_name ?? "LearnFlow Faculty",
    issuedAt: cert.issued_at,
    code: cert.code,
  };

  return (
    <div className="space-y-6 animate-fade-in-up w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/student/certificates"
          className="text-sm font-semibold text-muted hover:text-main"
        >
          &larr; Back to My Certificates
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={`/verify/${cert.code}`} className="btn-ghost text-sm">
            Public verification page
          </Link>
          <PrintButton label="Print" />
          <DownloadCertificateButton data={displayData} />
        </div>
      </div>

      {/* Luxury Navy & Gold Certificate Canvas */}
      <div className="w-full">
        <CertificateView data={displayData} />
      </div>
    </div>
  );
}
