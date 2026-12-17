# LearnFlow LMS & Study Planner (Monorepo)

LearnFlow is a full-stack Learning Management System with an adaptive Study Planner and real-time Live Dashboard cards.

## Repository Structure

- `frontend/` — Next.js 14 (App Router) + TypeScript + Tailwind CSS + Supabase Auth
- `backend/` — Node.js 20 + TypeScript + Express REST API (`/api/v1`)
- `supabase/` — SQL schema, RLS policies, seed data, and `04_dashboard_functions.sql`

## Running Locally

### 1. Supabase Setup
Run the SQL files in `supabase/` in order (`01_schema.sql`, `02_security.sql`, `03_seed.sql`, `04_dashboard_functions.sql`) in your Supabase SQL Editor.

### 2. Backend (`http://localhost:4000`)
```bash
cd backend
cp .env.example .env.local
npm install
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
- The frontend authenticates users via Supabase Auth and sends `Authorization: Bearer <access_token>` to the Express backend.
- The backend creates a per-request Supabase client forwarding that token so Supabase Row Level Security (RLS) remains the security boundary.
- CORS is restricted to `FRONTEND_ORIGIN` configured in `backend/.env.local` or `backend/.env`.
- Deployment: deploy `frontend/` to Vercel and `backend/` to any Node.js host (Render, Railway, Fly.io) with `FRONTEND_ORIGIN` set to your Vercel URL.
