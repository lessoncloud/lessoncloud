'use client';
import { LoadProblem } from '@/components/feedback';

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="workshop">
      <LoadProblem title="This page didn’t open" retry={reset}>
        Something got in the way on our side. Try again in a moment.
        {error.digest && <small className="mt-2 block">Reference {error.digest}</small>}
      </LoadProblem>
    </div>
  );
}
