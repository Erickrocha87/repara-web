import type { NextConfig } from "next";

const desenvolvimento = process.env.NODE_ENV === "development";

/**
 * Content Security Policy without nonces: a nonce needs every page rendered per request, and
 * `cacheComponents` with partial prefetching serves static shells (Next CSP guide), so inline
 * scripts stay allowed. It still blocks scripts, frames, plugins and forms from other origins,
 * `<base>` hijacking, and sending data anywhere but the panel and the map services: MapTiler (tiles
 * and geocoding with `PAINEL_MAPTILER_KEY`) and, without the key, the OpenStreetMap demo tiles and
 * Photon (`features/mapa`). Images: `blob:` is the profile photo preview, `data:` Leaflet's.
 * Development adds `'unsafe-eval'` (React's server error stacks) and drops the https upgrade.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${desenvolvimento ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://api.maptiler.com https://tile.openstreetmap.org",
  "font-src 'self'",
  "connect-src 'self' https://api.maptiler.com https://photon.komoot.io",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(desenvolvimento ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Do not announce the framework (`X-Powered-By: Next.js`).
  poweredByHeader: false,
  experimental: {
    // The profile photo is uploaded through a Server Action (default cap 1 MB). Vercel Functions
    // refuse request bodies above 4.5 MB, so the panel caps the photo at 4 MB (the backend accepts 5)
    // and this limit leaves room for the multipart overhead.
    serverActions: { bodySizeLimit: "4.5mb" },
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
          { key: "Content-Security-Policy", value: CSP },
          // A window this panel opens cannot reach back into it (and vice versa).
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
