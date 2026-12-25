import { redirect } from "next/navigation";

// Legacy self-registration approval gate removed; route visitors back to sign-in.
export default function PendingApprovalRedirect() {
  redirect(
    "/login?msg=" +
      encodeURIComponent("Accounts are issued directly by your institution administrator.")
  );
}
