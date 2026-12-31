import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The local SQLite stores and Privacy Pools request parser are server-only.
  serverExternalPackages: ['@0xbow/privacy-pools-v2-sdk', 'ethers'],
};

export default nextConfig;
