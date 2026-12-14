/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // pdfkit (used by @react-pdf/renderer) loads its built-in fonts through a
  // package "imports" alias (#standard-fonts/Helvetica), which Vercel's file
  // tracing can't follow. Without this every PDF route failed on Vercel with
  // "Cannot find module .../pdfkit/js/standard-fonts/Helvetica.cjs".
  outputFileTracingIncludes: {
    "/api/**/*": ["./node_modules/pdfkit/js/standard-fonts/**/*"],
  },
  async redirects() {
    // /login was the route's name before it was renamed to /signin —
    // keep old bookmarks/links working.
    return [{ source: "/login", destination: "/signin", permanent: true }];
  },
  async headers() {
    // Belt-and-suspenders against any caching layer (browser, CDN, or a
    // hosting provider's edge) serving a stale response for an app this
    // session-driven — every response should be revalidated. Restored
    // alongside setting AUTH_URL (see memory.md) while chasing a
    // /signin redirect loop in production.
    return [{ source: "/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] }];
  },
};

module.exports = nextConfig;
