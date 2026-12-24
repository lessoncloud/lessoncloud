import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'LessonCloud',
    short_name: 'LessonCloud',
    start_url: '/workspace/lessons',
    display: 'standalone',
    background_color: '#F6F7F9',
    theme_color: '#2563EB',
    icons: [
      { src: '/logo/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/logo/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/logo/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      { src: '/logo/lessoncloud-icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  };
}
