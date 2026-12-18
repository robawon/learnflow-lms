import { Router } from "express";
import { optionalAuth, requireActive, requireAuth, requireRole } from "../middleware/auth";
import { writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { idParamSchema } from "../schemas/common";
import {
  certificateCodeParamSchema,
  listCertificatesQuerySchema,
} from "../schemas/certificate.schema";
import {
  getCertificateDetail,
  issueCourseCertificate,
  listMyCertificates,
  verifyCertificateCode,
} from "../controllers/certificate.controller";

const router = Router();

// Public verification endpoint (declared before :id route)
router.get(
  "/certificates/verify/:code",
  optionalAuth,
  validate({ params: certificateCodeParamSchema }),
  verifyCertificateCode
);

// Student certificate inbox, issuance, and detail
router.get(
  "/me/certificates",
  requireAuth,
  requireRole("student"),
  validate({ query: listCertificatesQuerySchema }),
  listMyCertificates
);
router.post(
  "/courses/:id/certificate",
  requireAuth,
  requireRole("student"),
  writeRateLimiter,
  validate({ params: idParamSchema }),
  issueCourseCertificate
);
router.get(
  "/certificates/:id",
  requireAuth,
  requireActive,
  validate({ params: idParamSchema }),
  getCertificateDetail
);

export default router;
