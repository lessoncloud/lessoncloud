import type { NextConfig } from 'next';
import { loadEnvConfig } from '@next/env';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// One .env.local lives at the repository root; Next.js only reads its own app folder by default.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
loadEnvConfig(repoRoot, process.env.NODE_ENV === 'development', console, true);

const nextConfig: NextConfig = {
  // Isolated verification builds must not overwrite a running dev server's output.
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  // Development chunks have stable filenames across server restarts.
  ...(process.env.NODE_ENV === 'development' && { deploymentId: `dev-${process.pid}` }),
  webpack(config, { dev, isServer }) {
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
  serverExternalPackages: [
    '@prisma/client',
    'prisma',
    'pdfjs-dist',
    'pdfkit',
    'pptxgenjs',
    'sharp',
  ],
  outputFileTracingIncludes: {
    // Loaded by path at runtime, so tracing cannot discover them: pdf.js worker and fonts, the
    // PDF writer's font metrics, and the Hindi and Odia fonts used in exports.
    '/api/**': [
      '../../packages/db/src/generated/client/**/*',
      '../../node_modules/pdfjs-dist/standard_fonts/**/*',
      '../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
      '../../node_modules/pdfkit/js/data/**/*',
      '../../node_modules/@fontsource/noto-sans-devanagari/files/*-devanagari-?00-normal.woff',
      '../../node_modules/@fontsource/noto-sans-oriya/files/*-oriya-?00-normal.woff',
    ],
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
  async headers() {
    const base = process.env.MSS_BASE_URL || process.env.MODEL_STORAGE_URL;
    if (!base || process.env.MSS_ENABLED === 'false') return [];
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
      `connect-src 'self' blob: data: ${hosts} https://*.amazonaws.com https://*.sketchfab.com${hotReload}`,
      `img-src 'self' blob: data: ${hosts} https://*.amazonaws.com https://*.sketchfab.com https://*.googleusercontent.com`,
    ].join('; ');
    return ['/console/:path*', '/learn/:path*'].map((source) => ({
      source,
      headers: [{ key: 'Content-Security-Policy', value: policy }],
    }));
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
