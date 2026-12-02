import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Cache Components: `'use cache'`, `cacheTag`, `cacheLife` and `updateTag` (Next.js 16).
  cacheComponents: true,
  // One reusable App Shell prefetch per route; Next.js asks new projects to enable both.
  partialPrefetching: true,
};

export default nextConfig;
