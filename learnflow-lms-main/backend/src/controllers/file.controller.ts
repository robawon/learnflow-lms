import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { fileService } from "../services/file.service";

// Controller: creates a signed upload URL with server-controlled path prefix.
export async function createSignedUpload(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await fileService.createSignedUpload(
      req.supabase!,
      req.user!.id,
      req.profile,
      req.body
    );
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: creates a temporary signed download URL for an authorized storage object.
export async function createSignedDownload(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await fileService.createSignedDownload(
      req.supabase!,
      req.body.bucket,
      req.body.path,
      req.body.expiresIn
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
