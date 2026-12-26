'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { DOC_GROUPS, docsInGroup } from '@/lib/catalog';

export function DocsNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Handbook" className="space-y-6">
      <Link
        href="/docs"
        className={`block text-sm font-semibold ${pathname === '/docs' ? 'text-brand' : 'text-ink hover:text-brand'}`}
      >
        Handbook home
      </Link>
      {DOC_GROUPS.map((group) => (
        <div key={group}>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">{group}</p>
          <ul className="mt-2 space-y-1">
            {docsInGroup(group).map((doc) => {
              const href = `/docs/${doc.slug}`;
              const active = pathname === href;
              return (
                <li key={doc.slug}>
                  <Link
                    href={href}
                    className={`block rounded-control px-2 py-1.5 text-sm ${
                      active ? 'bg-surface font-semibold text-brand' : 'text-ink-dim hover:text-ink'
                    }`}
                  >
                    {doc.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
