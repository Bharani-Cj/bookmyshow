import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Dev server is also opened via hosts-file names (www.local.com → 127.0.0.1). Next 16 blocks
  // dev resources for unknown hosts, which leaves pages un-hydrated ("Reading…" forever).
  allowedDevOrigins: ['local.com', '*.local.com', ...(process.env.ALLOWED_DEV_ORIGINS?.split(',').filter(Boolean) ?? [])],
  // Playwright drives a real Firefox from the server; keep it out of the bundle.
  serverExternalPackages: ['playwright', 'playwright-core', 'pg'],
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'assets-in.bmscdn.com' }],
  },
};

export default nextConfig;
