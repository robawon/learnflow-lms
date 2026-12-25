import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { authRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import { loginByIdentifierSchema } from "../schemas/auth.schema";
import { completePasswordChange, loginByIdentifier } from "../controllers/auth.controller";

const router = Router();

router.post("/login", authRateLimiter, validate({ body: loginByIdentifierSchema }), loginByIdentifier);
router.post("/complete-password-change", requireAuth, authRateLimiter, completePasswordChange);

export default router;
