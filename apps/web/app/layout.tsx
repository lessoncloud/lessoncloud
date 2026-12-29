/**
 * Root layout.
 *
 * One set of typefaces for the whole application, self-hosted from `public/fonts` and declared with
 * `@font-face` in `globals.css`. Deliberately not Google Fonts: a marketplace that renders nothing
 * until fonts.googleapis.com answers is broken on a locked-down network, and the container build
 * cannot reach it at all.
 *
 * Plus Jakarta Sans for interface and display (geometric, slightly humanist, and not Inter — see the
 * type rules in `DESIGN.md`), JetBrains Mono for the identifiers and figures this product is made of,
 * so columns of hashes, CIDs and triangle counts line up.
 *
 * Learning, marketplace and asset tools share the light agent workspace theme.
 * Model stages keep their own rendering controls and materials.
 */
import type { Metadata, Viewport } from 'next';

import { Providers } from './providers';
import './globals.css';

const title = 'LessonCloud: the teacher’s companion for 3D lessons';
const description =
  'Turn any topic into a 3D lesson with live simulations your class can explore. For school teachers, lecturers and their students.';

export const metadata: Metadata = {
  title,
  description,
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/logo/lessoncloud-icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
  },
  manifest: '/manifest.webmanifest',
  openGraph: {
    title,
    description,
    type: 'website',
    // Apps keep a copy by address: give a new picture a new file name.
    images: [
      {
        url: '/logo/og-teach-in-3d.jpg',
        width: 1200,
        height: 630,
        alt: 'An astronaut teaching with a cutaway 3D rocket beside a classroom board',
      },
    ],
  },
};

export const viewport: Viewport = {
  // The page ground, so a mobile browser's chrome matches the page rather than framing it.
  themeColor: '#ffffff',
  colorScheme: 'light',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="relative min-h-screen">
        {/* Keyboard users land here first; the header's destinations are reachable but skippable. */}
        <a href="#main" className="vs-skip-link">
          Skip to content
        </a>

        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
