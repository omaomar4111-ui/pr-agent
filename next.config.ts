import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  env: {
    NEXT_PUBLIC_FEATURE_INSTAGRAM: process.env.FEATURE_INSTAGRAM === 'true' ? 'true' : 'false',
  },
  // Unfinished areas are not part of the product yet.
  async redirects() {
    return ['analytics', 'fleet', 'flows', 'pipeline', 'broadcast', 'comments', 'agents'].map((area) => ({
      source: `/${area}/:path*`,
      destination: '/dashboard',
      permanent: false,
    }));
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        // Merchant pages must not load inside another site; the public store chat may.
        source: '/((?!c/).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
        ],
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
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
