import type { NextConfig } from 'next';
import { loadEnvConfig } from '@next/env';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// One .env.local lives at the repository root; Next.js only reads its own app folder by default.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
loadEnvConfig(repoRoot, process.env.NODE_ENV === 'development', console, true);

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  outputFileTracingRoot: repoRoot,
  // Only the gateway client and password check are imported; Prisma is never bundled here.
  transpilePackages: ['@lessoncloud/db'],
  experimental: { serverActions: { bodySizeLimit: '100kb' } },
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
