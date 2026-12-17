// Next.js configuration.
// bodySizeLimit raises the default 1 MB limit so file uploads (materials, submissions) work up to 10 MB.
// rewrites() proxies /api/v1/* to the Express backend so the browser only makes same-origin requests.
const backendUrl =
  process.env.BACKEND_URL?.replace(/\/+$/, "") ||
  (process.env.NODE_ENV !== "production" ? "http://localhost:4000" : "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
  },
  async rewrites() {
    if (!backendUrl) {
      return [];
    }
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendUrl}/api/v1/:path*`,
      },
    ];
  },
};
export default nextConfig;
