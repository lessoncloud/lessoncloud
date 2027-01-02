'use client';
import { LoadProblem } from '../components/ui/problem';

/** A public page broke while being drawn. The workspace has its own (app/workspace/error.tsx). */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="grid min-h-[80dvh] place-items-center">
      <LoadProblem
        heading
        title="This page didn’t open"
        detail={
          <>
            Something got in the way on our side. Try again, or start from the home page.
            {error.digest && <small className="mt-2 block text-ink-faint">Reference {error.digest}</small>}
          </>
        }
        retry={reset}
        actions={<a href="/">Go to the home page</a>}
      />
    </main>
  );
}
