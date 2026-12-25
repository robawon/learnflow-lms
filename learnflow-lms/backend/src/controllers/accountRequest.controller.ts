import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { accountRequestService } from "../services/accountRequest.service";
import { isAdminProvisioningConfigured } from "../services/adminAccounts";

// Returns whether SUPABASE_SERVICE_ROLE_KEY is configured (boolean only, never leaks secret).
export function getProvisioningStatus(_req: AuthenticatedRequest, res: Response) {
  res.json({ data: { configured: isAdminProvisioningConfigured() } });
}

// Lists account requests visible to caller under RLS.
export async function listAccountRequests(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, status } = req.query as unknown as {
      page: number;
      pageSize: number;
      status?: string;
    };
    const result = await accountRequestService.list(req.supabase!, { page, pageSize, status });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Loads a single account request with rows.
export async function getAccountRequestDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountRequestService.getDetail(req.supabase!, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Department head (or admin): submits a new account request batch.
export async function createAccountRequest(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountRequestService.createRequest(req.supabase!, req.profile!, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Admin: processes a pending request and returns one-time credentials for CSV/PDF slips.
export async function processAccountRequestAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountRequestService.processRequest(
      req.supabase!,
      req.user!.id,
      String(req.params.id)
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Admin: rejects a pending request.
export async function rejectAccountRequestAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountRequestService.rejectRequest(
      req.supabase!,
      req.user!.id,
      String(req.params.id),
      req.body.note
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Admin: directly generates single or batch accounts without a request.
export async function provisionDirectAccountsAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountRequestService.provisionDirect(req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Admin: resets a user's password to a temporary password and revokes active sessions.
export async function resetUserPasswordAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountRequestService.resetPassword(req.user!.id, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
