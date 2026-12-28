import type { NextConfig } from 'next';
import { loadEnvConfig } from '@next/env';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
loadEnvConfig(repoRoot, process.env.NODE_ENV === 'development', console, true);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: repoRoot,
  env: {
    NEXT_PUBLIC_LESSONCLOUD_ORIGIN:
      process.env.NEXT_PUBLIC_LESSONCLOUD_ORIGIN ?? (process.env.NODE_ENV === 'production' ? 'https://lessoncloud.app' : 'http://localhost:3000'),
    NEXT_PUBLIC_ACADEMY_ORIGIN: process.env.NEXT_PUBLIC_ACADEMY_ORIGIN ?? 'http://localhost:3100',
  },
};

export default nextConfig;
