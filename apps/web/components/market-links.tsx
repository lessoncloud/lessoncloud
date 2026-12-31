'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  ['/learn/discover', 'Explore'],
  ['/pioneers', 'Pioneers'],
  ['https://academy.lessoncloud.app', 'Academy'],
  ['/pricing', 'Pricing'],
  ['/contact', 'Contact us'],
] as const;

/** The public menu, with the page being read marked. */
export function MarketLinks() {
  const path = usePathname();
  return (
    <div className="site-links">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </div>
  );
}
