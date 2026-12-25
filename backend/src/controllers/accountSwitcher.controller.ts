import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { accountSwitcherService } from "../services/accountSwitcher.service";

// Controller: lists live profile summaries for the authenticated user's linked accounts with storage mode metadata.
export async function listLinkedAccounts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const result = await accountSwitcherService.listLinkedAccountsWithMeta(req.supabase!);
    res.json({ data: result.data, meta: { storage: result.storage } });
  } catch (err) {
    next(err);
  }
}

// Controller: verifies credentials and links an existing active account to the current user.
export async function linkAccount(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountSwitcherService.linkAccount(req.supabase!, req.profile!, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: removes a linked account belonging to the current user.
export async function unlinkAccount(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await accountSwitcherService.unlinkAccount(
      req.supabase!,
      req.profile!,
      String(req.params.linkedUserId)
    );
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: re-verifies a linked account's password and returns a fresh Supabase session for switching.
export async function switchAccount(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountSwitcherService.switchAccount(req.supabase!, req.profile!, req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: verifies credentials live and returns a fresh session without requiring saved DB link tables.
export async function directSwitchAccount(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await accountSwitcherService.directSwitchAccount(req.supabase!, req.profile!, req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
