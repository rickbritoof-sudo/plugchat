import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // `next dev` refuses its own dev resources to a host it was not started for, and answers
  // /_next/static and /_next/hmr with a 308 to the same URL: no CSS, no JS, nothing hydrates.
  // A browser that reaches the server as 127.0.0.1 instead of localhost is the usual way in.
  allowedDevOrigins: ["127.0.0.1"],
  // PGlite loads its WASM from disk and pg uses optional native modules: not bundled
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // migrations are read from disk when the database opens: they ship with the Vercel functions
  outputFileTracingIncludes: { "/**": ["./db/migrations/**"] },
  poweredByHeader: false,
  // Browser safeguards: no other site can put the dashboard in an iframe to trick
  // clicks, guess file types or read where you came from. No search engines.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
  // Short URL for the webhook in the Meta dashboard: <your domain>/webhook
  async rewrites() {
    return [{ source: "/webhook", destination: "/api/webhooks/instagram" }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
