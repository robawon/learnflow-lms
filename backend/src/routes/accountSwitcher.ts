import { Router } from "express";
import { requireActive, requireAuth } from "../middleware/auth";
import { authRateLimiter, writeRateLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";
import {
  directSwitchSchema,
  linkAccountSchema,
  linkedUserIdParamSchema,
  switchAccountSchema,
} from "../schemas/accountSwitcher.schema";
import {
  directSwitchAccount,
  linkAccount,
  listLinkedAccounts,
  switchAccount,
  unlinkAccount,
} from "../controllers/accountSwitcher.controller";

const router = Router();

// All account switcher endpoints require an authenticated, active account.
router.use(requireAuth, requireActive);

router.get("/", listLinkedAccounts);
router.post("/link", authRateLimiter, validate({ body: linkAccountSchema }), linkAccount);
router.post("/switch", authRateLimiter, validate({ body: switchAccountSchema }), switchAccount);
router.post("/direct-switch", authRateLimiter, validate({ body: directSwitchSchema }), directSwitchAccount);
router.delete(
  "/:linkedUserId",
  writeRateLimiter,
  validate({ params: linkedUserIdParamSchema }),
  unlinkAccount
);

export default router;
