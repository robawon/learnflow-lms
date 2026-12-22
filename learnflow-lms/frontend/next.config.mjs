// Next.js configuration.
// bodySizeLimit raises the default 1 MB limit so file uploads (materials, submissions) work up to 10 MB.
// /api/v1/* requests are proxied by app/api/v1/[...path]/route.ts so the HttpOnly lf_access_token cookie
// is forwarded as a Bearer token when browser Supabase sessions are unavailable (e.g. inside iframes).

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  onDemandEntries: {
    maxInactiveAge: 60 * 60 * 1000,
    pagesBufferLength: 25,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
      allowedOrigins: ["localhost:3000", "127.0.0.1:3000", "*.run.app", "*.vercel.app"],
    },
  },
};
export default nextConfig;
