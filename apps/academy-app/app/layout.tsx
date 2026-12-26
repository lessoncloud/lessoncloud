import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { AcademyShell } from '@/components/academy-shell';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'LessonCloud Academy',
    template: '%s — LessonCloud Academy',
  },
  description:
    'Guided LessonCloud learning paths and detailed docs. Official certification names are pending.',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/logo/lessoncloud-icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
  colorScheme: 'light',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <AcademyShell>{children}</AcademyShell>
      </body>
    </html>
  );
}
