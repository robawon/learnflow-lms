import { NextResponse, type NextRequest } from "next/server";
import {
  readSavedAccounts,
  toPublicSavedAccounts,
  verifySameOriginRequest,
  writeSavedAccountsCookie,
} from "@/lib/auth/savedAccountsCookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// DELETE /auth/accounts/[userId] — removes one remembered account from the encrypted device cookie.
export async function DELETE(
  request: NextRequest,
  { params }: { params: { userId: string } }
) {
  if (!verifySameOriginRequest(request)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Cross-origin requests are not allowed." } },
      { status: 403 }
    );
  }

  const targetId = params.userId?.trim() ?? "";
  if (!targetId) {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Missing account ID." } },
      { status: 400 }
    );
  }

  const existing = readSavedAccounts(request);
  const remaining = existing.filter((a) => a.id !== targetId);

  const response = NextResponse.json({
    data: toPublicSavedAccounts(remaining),
  });
  writeSavedAccountsCookie(request, response, remaining);
  return response;
}
