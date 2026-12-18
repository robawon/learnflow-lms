import { createApp } from "./app";
import { env } from "./config/env";

// Creates and exports the Express app; only binds a local port outside Vercel serverless.
const app = createApp();

if (!process.env.VERCEL) {
  app.listen(env.PORT, () => {
    console.log(`LearnFlow backend listening on http://localhost:${env.PORT}/api/v1`);
  });
}

export default app;
