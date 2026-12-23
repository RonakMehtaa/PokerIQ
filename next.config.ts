import type { NextConfig } from "next";

const root = process.cwd();
const development = process.env.NODE_ENV !== "production";
let storageOrigin = "";
try {
  const url = new URL(process.env.SUPABASE_URL ?? "");
  if (
    url.protocol === "https:" ||
    development ||
    url.hostname === "127.0.0.1" ||
    url.hostname === "localhost"
  )
    storageOrigin = url.origin;
} catch {
  /* Synthetic previews have no private storage endpoint. */
}
const policy = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline'" + (development ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "worker-src 'self' blob:",
  ["connect-src 'self'", storageOrigin, development ? "ws: wss:" : ""]
    .filter(Boolean)
    .join(" "),
].join("; ");

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingRoot: root,
  turbopack: { root },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: policy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/hand-lab",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=()",
          },
        ],
      },
      {
        source: "/offline-logger",
        headers: [{ key: "X-PokerIQ-Public-Shell", value: "1" }],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default config;
