import type { NextConfig } from "next";

const apiBase =
  process.env.API_URL ??
  (process.env.NODE_ENV === "production"
    ? "http://localhost:4000"
    : "http://localhost:4000");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // This VM has 6 GB shared RAM: cap build parallelism to avoid OOM kills.
  experimental: { cpus: 1 },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiBase}/api/v1/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [{ protocol: "http", hostname: "localhost" }],
  },
};

export default nextConfig;
