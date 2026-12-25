import { redirect } from "next/navigation";

// Legacy instructor applications queue removed in Phase 1 (self-registration disabled).
export default function AdminApplicationsRemovedRedirect() {
  redirect("/admin?msg=" + encodeURIComponent("Instructor applications were retired. Accounts are issued by administrators."));
}
