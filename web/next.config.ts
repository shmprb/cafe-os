import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  distDir: process.env.CAFE_NEXT_DIST || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators:false,
  poweredByHeader:false,
};
export default nextConfig;
