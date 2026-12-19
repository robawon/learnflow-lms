import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { profileService } from "../services/profile.service";

// Controller: returns the authenticated user's profile, avatar URL, and latest application.
export async function getMe(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await profileService.getMe(req.supabase!, req.user!.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: creates the authenticated user's missing profile from Auth metadata (never client body).
export async function ensureMyProfile(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await profileService.ensureOwnProfile(req.supabase!, req.user!);
    res.status(data.created ? 201 : 200).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates editable profile fields for the authenticated user.
export async function updateMe(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await profileService.updateOwnProfile(req.supabase!, req.user!.id, req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
