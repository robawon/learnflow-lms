import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

// Loads root .env / .env.local if present so Secrets or local env files work seamlessly.
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const rootDir = process.cwd();
const backendDir = path.resolve(rootDir, "learnflow-lms/backend");
const frontendDir = path.resolve(rootDir, "learnflow-lms/frontend");

// Resolves Supabase credentials from any standard env var name, falling back to safe placeholders so the public UI can preview before secrets are added.
const supabaseUrl =
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://placeholder.supabase.co";
const supabaseAnonKey =
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "placeholder-anon-key";

const origins = new Set<string>(["http://localhost:3000", "http://127.0.0.1:3000"]);
if (process.env.APP_URL) {
  origins.add(process.env.APP_URL.replace(/\/+$/, ""));
}
if (process.env.FRONTEND_ORIGIN) {
  for (const o of process.env.FRONTEND_ORIGIN.split(",")) {
    const trimmed = o.trim();
    if (trimmed) origins.add(trimmed);
  }
}

const isPlaceholderSupabase =
  supabaseUrl === "https://placeholder.supabase.co" || supabaseAnonKey === "placeholder-anon-key";

if (isPlaceholderSupabase) {
  console.log(
    "[LearnFlow] Starting preview with placeholder Supabase credentials. Add SUPABASE_URL and SUPABASE_ANON_KEY in Secrets to enable auth and database queries."
  );
}

const sharedBackendEnv: NodeJS.ProcessEnv = {
  ...process.env,
  PORT: "4000",
  NODE_ENV: process.env.NODE_ENV === "production" ? "production" : "development",
  FRONTEND_ORIGIN: Array.from(origins).join(","),
  SUPABASE_URL: supabaseUrl,
  SUPABASE_ANON_KEY: supabaseAnonKey,
};

const sharedFrontendEnv: NodeJS.ProcessEnv = {
  ...process.env,
  PORT: "3000",
  HOSTNAME: "0.0.0.0",
  NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: supabaseAnonKey,
  BACKEND_URL: "http://127.0.0.1:4000",
};

const tsxBin = path.resolve(backendDir, "node_modules/.bin/tsx");
const nextBin = path.resolve(frontendDir, "node_modules/.bin/next");

const children: ChildProcess[] = [];
let shuttingDown = false;

// Gracefully stops both child processes when the preview server restarts or exits.
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[LearnFlow] Received ${signal}, stopping backend and frontend...`);
  for (const child of children) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

// Installs subproject dependencies automatically if missing (e.g. after snapshot restore).
function ensureSubprojectDeps(dir: string, binPath: string, label: string) {
  if (fs.existsSync(binPath)) return;
  console.log(`[LearnFlow] Installing dependencies for ${label}...`);
  const result = spawnSync("npm", ["install", "--no-audit", "--no-fund"], {
    cwd: dir,
    stdio: "inherit",
  });
  if (result.status !== 0 || !fs.existsSync(binPath)) {
    console.error(`[LearnFlow] Failed to install dependencies in ${label}.`);
    process.exit(result.status ?? 1);
  }
}

ensureSubprojectDeps(backendDir, tsxBin, "learnflow-lms/backend");
ensureSubprojectDeps(frontendDir, nextBin, "learnflow-lms/frontend");

const backendProc = spawn(tsxBin, ["src/server.ts"], {
  cwd: backendDir,
  env: sharedBackendEnv,
  stdio: "inherit",
});
children.push(backendProc);

const nextDir = path.resolve(frontendDir, ".next");
const useStartMode =
  process.env.LEARNFLOW_USE_PROD_SERVER === "true" &&
  fs.existsSync(path.resolve(nextDir, "BUILD_ID"));

// Removes stale production build artifacts when booting Next.js dev mode so chunk manifests never collide.
if (!useStartMode && fs.existsSync(path.resolve(nextDir, "BUILD_ID"))) {
  fs.rmSync(nextDir, { recursive: true, force: true });
}

const frontendArgs = useStartMode
  ? ["start", "-p", "3000", "-H", "0.0.0.0"]
  : ["dev", "-p", "3000", "-H", "0.0.0.0"];

const frontendProc = spawn(nextBin, frontendArgs, {
  cwd: frontendDir,
  env: sharedFrontendEnv,
  stdio: "inherit",
});
children.push(frontendProc);

// Pre-warms primary public routes and their client chunks once Next.js starts listening so cold loads never hit ChunkLoadError.
async function warmPublicRoutes() {
  const routes = ["/", "/courses", "/login", "/register", "/verify"];
  for (let attempt = 0; attempt < 30; attempt++) {
    if (shuttingDown) return;
    try {
      const res = await fetch("http://127.0.0.1:3000/");
      if (res.ok) {
        const html = await res.text();
        const chunkMatches = html.match(/\/_next\/static\/[^"\\]+/g) ?? [];
        for (const chunk of Array.from(new Set(chunkMatches))) {
          await fetch(`http://127.0.0.1:3000${chunk}`).catch(() => null);
        }
        break;
      }
    } catch {
      // Server still booting; wait briefly and retry.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  for (const route of routes.slice(1)) {
    if (shuttingDown) return;
    try {
      const res = await fetch(`http://127.0.0.1:3000${route}`);
      if (res.ok) {
        const html = await res.text();
        const chunkMatches = html.match(/\/_next\/static\/[^"\\]+/g) ?? [];
        for (const chunk of Array.from(new Set(chunkMatches))) {
          await fetch(`http://127.0.0.1:3000${chunk}`).catch(() => null);
        }
      }
    } catch {
      // Non-fatal warmup failure; Next.js will compile on demand.
    }
  }
}

void warmPublicRoutes();

backendProc.on("exit", (code) => {
  if (!shuttingDown && code !== 0) {
    console.error(`[LearnFlow] Backend exited with code ${code}`);
    shutdown("backend-exit");
  }
});

frontendProc.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[LearnFlow] Frontend exited with code ${code}`);
    process.exit(code ?? 1);
  }
});
