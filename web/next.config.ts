import type { NextConfig } from "next";
import { publicAddress } from "./lib/site";

// The address goes into prebuilt pages and headers, so a mistake in it has to stop the build.
const built = publicAddress() ?? "";
const role = process.env.CAFE_SITE || "team";
if (process.env.VERCEL) {
  const team = publicAddress(process.env.CAFE_TEAM_ORIGIN ?? "");
  const customer = publicAddress(process.env.CAFE_CUSTOMER_ORIGIN ?? "");
  if (!team || !customer || team === customer || !built ||
      (role === "team" ? built !== team : role === "customer" ? built !== customer :
        role !== "founder" || built === team || built === customer)) {
    throw new Error("Set the site role and three distinct HTTPS addresses for Maître.");
  }
  if (!publicAddress(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "") || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Set the hosted Supabase URL and publishable key.");
  }
}
if (process.env.CAFE_LISTED && !publicAddress(process.env.CAFE_LISTED)) throw new Error("CAFE_LISTED must be the public https address of the site to list.");

const dev = process.env.NODE_ENV === "development";
const accounts = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

// What a page may load and who may show it. Pages are built ahead of time, so their
// inline start-up scripts cannot carry a one-time code: that is why 'unsafe-inline' stays.
const policy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `connect-src 'self'${URL.canParse(accounts) ? " " + new URL(accounts).origin : ""}${dev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  distDir: process.env.CAFE_NEXT_DIST || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  env: { CAFE_BUILT_FOR: built, CAFE_BUILT_SITE: role },
  // Next.js holds a request in memory before a route sees it. Nothing here accepts more than 16 KB.
  experimental: { proxyClientMaxBodySize: "2mb" },
  devIndicators:false,
  poweredByHeader:false,
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: policy },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ...(built ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
    ],
  }],
};
export default nextConfig;
