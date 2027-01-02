'use client';
import { LoadProblem } from '../components/ui/problem';
import './globals.css';

/** The last resort: the frame around every page broke, so this draws its own. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body>
        <title>LessonCloud</title>
        <main className="grid min-h-dvh place-items-center">
          <LoadProblem
            heading
            title="LessonCloud didn’t open"
            detail={error.digest ? `Try again in a moment. Reference ${error.digest}` : 'Try again in a moment.'}
            retry={() => window.location.reload()}
          />
        </main>
      </body>
    </html>
  );
}
