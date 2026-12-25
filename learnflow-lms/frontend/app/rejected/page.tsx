import { redirect } from "next/navigation";

// Legacy instructor rejection/reapply page removed; route visitors back to sign-in.
export default function RejectedRedirect() {
  redirect(
    "/login?error=" +
      encodeURIComponent("This account is not active. Please contact your institution administrator.")
  );
}
