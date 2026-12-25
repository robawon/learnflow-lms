# LearnFlow LMS & Study Planner (Monorepo)

LearnFlow is a full-stack Learning Management System with an adaptive Study Planner, real-time Live Dashboard telemetry, and role-based portals for **Admin**, **Instructor**, and **Student**.

## Repository Structure

<<<<<<< HEAD
View your app in AI Studio: https://ai.studio/apps/2012f3f3-6154-4e53-a85d-7f4f13da01ba
=======
- `frontend/` — Next.js 14 (App Router) + TypeScript + Tailwind CSS (Supabase Auth only; proxies `/api/v1/*` to `BACKEND_URL`)
- `backend/` — Node.js 20 + TypeScript + Express REST API (`/api/v1`, Zod validation, per-request Supabase RLS client)
- `supabase/` — Numbered PostgreSQL schema, RLS policies, triggers, RPC functions, and seed data
- `docs/openapi.yaml` — REST API contract
>>>>>>> 6a3e3a7 (chore: snapshot current fixes before advisor-plan Phase 1)

## Running Locally

### 1. Supabase Setup
Run the SQL files in `supabase/` in exact numerical order in your Supabase SQL Editor:
1. `01_schema.sql`
2. `02_security.sql`
3. `03_seed.sql`
4. `04_dashboard_functions.sql`
5. `05_registration_enum.sql` *(run on its own before `06` so PostgreSQL commits the enum value)*
6. `06_instructor_applications.sql`
7. `07_announcements_and_notifications.sql`
8. `08_quizzes_discussions_groups_certificates.sql`

### 2. Backend (`http://localhost:4000`)
```bash
cd backend
cp .env.example .env.local
npm install
npm test
npm run dev
```

The backend loads `.env.local` first for local development and falls back to `.env`. Environment variables provided by the host take precedence over either file.

### 3. Frontend (`http://localhost:3000`)
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

## Security & Architecture
- **Frontend**: Contains UI, routing, forms, and API clients (`lib/api/`). Supabase is used exclusively for Auth (`signUp`, `signIn`, `signOut`, session refresh, password recovery) and realtime channel subscriptions; all data reads/writes go through Express `/api/v1`.
- **Backend**: Owns all business rules, validation (`zod`), pagination, rate limiting, and per-request Supabase clients initialized with the user's Bearer access token so RLS remains enforced (no `service_role` key).
- **Separate Vercel Deployments**:
  - Frontend project: set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `BACKEND_URL` (your deployed backend URL without trailing slash).
  - Backend project: set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `FRONTEND_ORIGIN` (comma-separated allowed origins, e.g. your frontend Vercel URL).
