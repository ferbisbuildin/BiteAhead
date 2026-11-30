import type { NextConfig } from "next";

// Static export: FastAPI serves web/out, so the page and the API share one origin (cookies, SSE, OAuth redirect).
const nextConfig: NextConfig = {
  output: "export",
  turbopack: { root: __dirname },
  images: { unoptimized: true },
};

export default nextConfig;
