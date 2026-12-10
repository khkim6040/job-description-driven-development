import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The site is fully static: demo data lives in src/data/demos and the build needs no
  // environment variables. On Vercel, set the project Root Directory to `web` and keep the
  // defaults — the same `npm run build` works locally.
  reactStrictMode: true,
};

export default nextConfig;
