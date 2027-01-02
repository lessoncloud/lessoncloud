import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/** What went wrong, beside the button that caused it. `small` is for buttons in table rows. */
export function Problem({ children, small }: { children: ReactNode; small?: boolean }) {
  return (
    <span role="alert" className={`flex items-start gap-2 rounded-control bg-bad-tint text-left font-semibold text-bad ${small ? 'max-w-64 whitespace-normal px-2.5 py-1.5 text-xs' : 'px-3 py-2.5 text-sm'}`}>
      <CircleAlert size={small ? 14 : 17} className="mt-px shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </span>
  );
}
