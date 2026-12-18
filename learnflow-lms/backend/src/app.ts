import express from "express";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env";
import { apiRateLimiter } from "./middleware/rateLimit";
import { errorHandler } from "./middleware/errorHandler";
import v1Routes from "./routes/index";

// Creates and configures the Express application with security middleware and /api/v1 routes.
export function createApp() {
  const app = express();

  // Behind Vercel's proxy, trust the first proxy so the rate limiter sees the real visitor address.
  app.set("trust proxy", 1);

  app.use(helmet());

  const allowedOrigins = env.FRONTEND_ORIGIN.split(",")
    .map((o) => o.trim())
    .filter((o) => o.length > 0 && o !== "*");

  console.log("CORS allowed origins:", allowedOrigins.join(", ") || "(none)");

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization"],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    })
  );

  app.use(express.json({ limit: "1mb" }));
  app.use("/api/v1", apiRateLimiter, v1Routes);

  app.use(errorHandler);
  return app;
}

// Default export so hosts such as Vercel can find and run the Express app.
export default createApp();