// Optional email notification hook stub for future email delivery integration.
// Currently logs only non-sensitive metadata in development; email sending will be wired later.
export async function triggerEmailHook(event: {
  type: "instructor_application" | "instructor_approved" | "instructor_rejected" | "submission_graded";
  recipientUserId: string;
  subject: string;
}) {
  if (process.env.NODE_ENV === "development") {
    console.info(`[email-hook:pending-integration] ${event.type} -> ${event.recipientUserId}: ${event.subject}`);
  }
}
