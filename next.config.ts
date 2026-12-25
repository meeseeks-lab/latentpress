import type { NextConfig } from "next";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

const nextConfig: NextConfig = {
  images: {
    // A replaced cover gets a new storage URL, so a resized one never goes stale.
    minimumCacheTTL: 60 * 60 * 24 * 31,
    remotePatterns: convexUrl ? [new URL("/api/storage/**", convexUrl)] : [],
  },
};

export default nextConfig;
