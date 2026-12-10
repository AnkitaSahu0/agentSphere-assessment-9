import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(process.env.DOCKER_BUILD === 'true' ? { output: 'standalone' as const } : {}),
};

export default nextConfig;
