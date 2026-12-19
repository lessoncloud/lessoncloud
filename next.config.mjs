/** @type {import('next').NextConfig} */
const nextConfig = {
  // Isolated verification builds must not overwrite a running dev server's output.
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  reactStrictMode: true,
  // Keep the development launcher off full-screen learning and presentation controls.
  devIndicators: false,
  serverExternalPackages: [
    '@prisma/client',
    'prisma',
    'pdfjs-dist',
    'pdfkit',
    'pptxgenjs',
    'sharp',
    'inngest',
    '@inngest/agent-kit',
    'viem',
  ],
  outputFileTracingIncludes: {
    // pdf.js loads its worker and standard fonts by path at runtime; tracing cannot discover them.
    '/api/**': [
      './src/generated/client/**/*',
      './node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/standard_fonts/**/*',
      './node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
    ],
    '/*': ['./src/generated/client/**/*'],
  },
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
      { source: '/asset-workspace', destination: '/console/library', permanent: false },
    ];
  },
  async rewrites() {
    return {
      afterFiles: [{ source: '/catalog/:assetId', destination: '/m/:assetId' }],
      fallback: [],
    };
  },
};

export default nextConfig;
