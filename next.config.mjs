/** @type {import('next').NextConfig} */
const nextConfig = {
  // Cache functions and components with `'use cache'`, instead of whole routes.
  cacheComponents: true,
  // Required with Cache Components for pages with dynamic params: without
  // it, a page prerendered at build time ignores later invalidations.
  partialPrefetching: true,
  // `@libsql/client` relies on a native binding when it talks to a local
  // `file:` database (used by the E2E test-suite), so it must not be bundled.
  serverExternalPackages: ['@libsql/client', 'libsql'],
};

export default nextConfig;
