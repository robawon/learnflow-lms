import { redirect } from "next/navigation";
import DeptAccountRequestsClient, {
  type AccountRequestSummary,
} from "@/components/lms/DeptAccountRequestsClient";
import PageHeader from "@/components/ui/PageHeader";
import { getOrEnsureServerProfile, getServerAccessToken, serverApiFetchPaginated } from "@/lib/api/server";

// Department Head Account Requests page.
export default async function DeptAccountRequestsPage() {
  const token = await getServerAccessToken();
  if (!token) redirect("/login");

  const profileResult = await getOrEnsureServerProfile(token);
  const profile = profileResult.profile;
  if (!profile) redirect("/login");

  let requests: AccountRequestSummary[] = [];
  let loadError: string | undefined;

  try {
    const res = await serverApiFetchPaginated<AccountRequestSummary>(
      "/department-head/account-requests?page=1&pageSize=50",
      { token }
    );
    requests = res.data;
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Could not load account requests.";
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="Account Requests"
        subtitle="Request student or instructor accounts for your department. Administrators generate IDs and temporary password slips."
      />
      <DeptAccountRequestsClient
        initialRequests={requests}
        initialError={loadError}
        departmentAssigned={Boolean(profile.department_id)}
      />
    </div>
  );
}
