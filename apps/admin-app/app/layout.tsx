import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'LessonCloud Admin', template: '%s · LessonCloud Admin' },
  robots: { index: false, follow: false },
  icons: { icon: '/favicon.ico' },
};
export const viewport: Viewport = { themeColor: '#161b2e' };
/** Every page depends on the signed-in administrator, and each response needs its own CSP nonce. */
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
