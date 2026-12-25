import { redirect } from "next/navigation";
import AdminAuditLogClient from "@/components/lms/AdminAuditLogClient";
import PageHeader from "@/components/ui/PageHeader";
import { getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";
import type { AuditLogEntry, PaginationMeta } from "@/lib/types";

const EMPTY_META: PaginationMeta = { page: 1, pageSize: 50, total: 0, totalPages: 1 };

// Admin read-only Audit Log page.
export default async function AdminAuditLogPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  let entries: AuditLogEntry[] = [];
  let meta: PaginationMeta = EMPTY_META;
  let loadError: string | undefined;

  try {
    const res = await serverApiFetchPaginated<AuditLogEntry>("/admin/audit-log?page=1&pageSize=50", {
      token,
    });
    entries = res.data;
    meta = res.meta ?? EMPTY_META;
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Could not load audit log.";
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Audit Log"
        subtitle="Immutable record of institutional role, department, and account actions."
      />
      <AdminAuditLogClient
        initialEntries={entries}
        initialMeta={meta}
        initialError={loadError}
      />
    </div>
  );
}
