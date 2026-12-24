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
