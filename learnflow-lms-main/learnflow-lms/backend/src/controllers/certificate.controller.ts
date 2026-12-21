import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { certificateService } from "../services/certificate.service";

// Controller: lists certificates earned by the authenticated student.
export async function listMyCertificates(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const result = await certificateService.listMine(req.supabase!, req.user!.id, { page, pageSize });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: returns one certificate by ID.
export async function getCertificateDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await certificateService.getDetail(req.supabase!, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: issues (or retrieves) a certificate for a course when requirements are met.
export async function issueCourseCertificate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await certificateService.issueForCourse(req.supabase!, String(req.params.id));
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: verifies a certificate publicly by its verification code.
export async function verifyCertificateCode(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await certificateService.verifyCode(req.supabase!, String(req.params.code));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
