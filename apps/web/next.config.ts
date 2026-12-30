import type { NextConfig } from 'next';
import { loadEnvConfig } from '@next/env';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminOrigin } from './lib/admin-origin';
import { PrismaPlugin } from '@prisma/nextjs-monorepo-workaround-plugin';

// One .env.local lives at the repository root; Next.js only reads its own app folder by default.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
loadEnvConfig(repoRoot, process.env.NODE_ENV === 'development', console, true);

const nextConfig: NextConfig = {
  // Isolated verification builds must not overwrite a running dev server's output.
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  // Development chunks have stable filenames across server restarts.
  ...(process.env.NODE_ENV === 'development' && { deploymentId: `dev-${process.pid}` }),
  webpack(config, { dev, isServer }) {
    // The Prisma client is generated inside packages/db and bundled; copy its query engine next to
    // the server output so the deployed functions can find it.
    if (isServer && !dev) config.plugins = [...(config.plugins ?? []), new PrismaPlugin()];
    // App Router internals also embed installation-specific module IDs.
    // Keep Next's runtime and Pages Router filenames intact for hot reload.
    if (dev && !isServer && typeof config.output.filename === 'string') {
      const filename = config.output.filename;
      config.output.filename = ({ chunk }: { chunk?: { name?: string } }) =>
        chunk?.name === 'app-pages-internals' || chunk?.name?.startsWith('app/')
          ? filename.replace('[name]', '[name]-[contenthash:12]')
          : filename;
    }
    return config;
  },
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
    // The old built-in admin page; bookmarks and history still point at it.
    return ['/workspace/platform', '/workspace/platform/:path*'].map((source) => ({
      source,
      destination: adminOrigin(),
      permanent: false,
    }));
  },
  async headers() {
    // VR and AR (WebXR) must be allowed explicitly for this site, including inside its own frames.
    const xr = {
      source: '/:path*',
      headers: [{ key: 'Permissions-Policy', value: 'xr-spatial-tracking=(self)' }],
    };
    const base = process.env.MSS_BASE_URL || process.env.MODEL_STORAGE_URL;
    if (!base || process.env.MSS_ENABLED === 'false') return [xr];
    // Origins only. Never include credentials, paths or signed URL queries in a policy.
    const endpoints = [
      base,
      ...(process.env.MSS_FILE_ORIGINS ?? '').split(','),
      process.env.S3_ENDPOINT,
      process.env.NEXT_PUBLIC_API_BASE_URL,
    ];
    const origins = new Set<string>();
    for (const endpoint of endpoints) {
      if (!endpoint || !URL.canParse(endpoint)) continue;
      const url = new URL(endpoint);
      if (['https:', 'http:'].includes(url.protocol)) origins.add(url.origin);
    }
    const hosts = [...origins].join(' ');
    const hotReload = process.env.NODE_ENV === 'development' ? ' ws: wss:' : '';
    const policy = [
      // cdn.jsdelivr.net: the VR controller and hand models (WebXR input profiles).
      `connect-src 'self' blob: data: ${hosts} https://*.amazonaws.com https://*.sketchfab.com https://challenges.cloudflare.com https://cdn.jsdelivr.net${hotReload}`,
      `img-src 'self' blob: data: ${hosts} https://*.amazonaws.com https://*.sketchfab.com https://*.googleusercontent.com`,
    ].join('; ');
    return [
      xr,
      ...['/workspace/:path*', '/learn/:path*'].map((source) => ({
        source,
        headers: [{ key: 'Content-Security-Policy', value: policy }],
      })),
    ];
  },
};

export default nextConfig;
