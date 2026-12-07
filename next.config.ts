import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  experimental: {
    // The profile photo is uploaded through a Server Action (default cap 1 MB); the backend
    // accepts 5 MB, plus the multipart overhead.
    serverActions: { bodySizeLimit: "6mb" },
  },
  partialPrefetching: true,
  // `next dev` would print to the terminal, in `api` mode real data (WD7 W7-9): Server Function
  // arguments, incoming request URLs (with the search `q`), and server `fetch` lines with the
  // backend URL (its `q` included). The fetch lines have no key that turns them all off: with
  // `logging.fetches` unset, a fetch with a cache warning is still printed with its full URL
  // (`next/dist/server/dev/log-requests.js#logFetchMetric`). Only `false` skips the whole
  // request logger (`next-dev-server.js` checks `logging !== false`); it also covers the
  // browser console forwarding. Development only; it does not change the production server.
  logging: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // The panel is never framed (clickjacking).
          { key: "X-Frame-Options", value: "DENY" },
          // Paths carry query strings (search terms); do not send them to other sites.
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // HTTPS only from the first visit on (browsers ignore it over plain http, e.g. localhost).
          // No includeSubDomains: other hosts of the domain are not ours to decide.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // The panel never uses the camera, the microphone, the location or payments.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
