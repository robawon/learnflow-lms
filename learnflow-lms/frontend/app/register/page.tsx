import { redirect } from "next/navigation";

// Self-registration is disabled: accounts are issued by institution administrators.
export default function RegisterDisabledRedirect() {
  redirect(
    "/login?msg=" +
      encodeURIComponent("Accounts are issued by your institution administrator. Please sign in.")
  );
}
