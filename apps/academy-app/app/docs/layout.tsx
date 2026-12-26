import type { ReactNode } from 'react';

import { DocsNav } from '@/components/docs-nav';

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-8 lg:self-start">
        <details className="rounded-card border border-hairline p-4 lg:hidden">
          <summary className="cursor-pointer text-sm font-semibold text-ink">Handbook contents</summary>
          <div className="mt-4">
            <DocsNav />
          </div>
        </details>
        <div className="hidden lg:block lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto lg:border-r lg:pr-4">
          <DocsNav />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
