/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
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
    //
    // The rest are standard browser protections (security review 2026-12,
    // finding 10): no framing by other sites (clickjacking), no MIME
    // sniffing, no full URLs leaked to other sites, HTTPS only, and no
    // camera/mic/location access. A full Content-Security-Policy is a
    // later, separately tested step.
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
