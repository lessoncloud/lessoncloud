import type { NextConfig } from 'next';
import { loadEnvConfig } from '@next/env';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// One .env.local lives at the repository root; Next.js only reads its own app folder by default.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
loadEnvConfig(repoRoot);

const nextConfig: NextConfig = {
  // Isolated verification builds must not overwrite a running dev server's output.
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  // Development chunks have stable filenames across server restarts.
  ...(process.env.NODE_ENV === 'development' && { deploymentId: `dev-${process.pid}` }),
  reactStrictMode: true,
  // Keep the development launcher off full-screen learning and presentation controls.
  devIndicators: false,
  // Trace server files from the monorepo root so the workspace packages are deployed too.
  outputFileTracingRoot: repoRoot,
  serverExternalPackages: ['@prisma/client', 'prisma'],
  outputFileTracingIncludes: {
    '/api/**': ['../../packages/db/src/generated/client/**/*'],
    '/*': ['../../packages/db/src/generated/client/**/*'],
  },
  transpilePackages: ['@lessoncloud/types', '@lessoncloud/storage', '@lessoncloud/db'],
  experimental: {
    serverActions: { bodySizeLimit: '2mb' },
  },
  env: {
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL ?? '/api/v1',
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  async redirects() {
    return [
      {
        source: '/console/notifications',
        destination: '/console/learn/notifications',
        permanent: false,
      },
      { source: '/console/account', destination: '/console/learn/settings', permanent: false },
      { source: '/console/help', destination: '/console/learn/help', permanent: false },
      ...[
        'classes',
        'campus',
        'lessons',
        'simulations',
        'spaces',
        'field-guides',
        'career',
        'ventures',
      ].map((page) => ({
        source: `/console/${page}/:path*`,
        destination: '/console/learn',
        permanent: false,
      })),
      ...['activities', 'programs', 'author'].map((page) => ({
        source: `/console/learn/${page}/:path*`,
        destination: '/console/learn',
        permanent: false,
      })),
      {
        source:
          '/console/learn/:id([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})',
        destination: '/console/learn',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
