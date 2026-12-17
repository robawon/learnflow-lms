import { createApp } from "./app";
import { env } from "./config/env";

// Starts the Express HTTP server on the configured port.
const app = createApp();

app.listen(env.PORT, () => {
  console.log(`LearnFlow backend listening on http://localhost:${env.PORT}/api/v1`);
});
