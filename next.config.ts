import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Playwright drives a real Firefox from the server; keep it out of the bundle.
  serverExternalPackages: ['playwright', 'playwright-core', 'pg'],
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'assets-in.bmscdn.com' }],
  },
};

export default nextConfig;
