import { z } from "zod";
import { paginationQuerySchema } from "./common";

// Query parameters for listing the authenticated user's notifications.
export const listNotificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
