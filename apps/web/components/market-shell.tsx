import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { BrandLogo } from './brand-logo';

export function Wordmark({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  return (
    <span className="learning-site-brand">
      <BrandLogo variant={variant} size={30} />
      <span>LessonCloud</span>
    </span>
  );
}
export function MarketHeader() {
  return (
    <header className="public-site-header">
      <nav className="learning-site-nav" aria-label="Main navigation">
        <Link href="/" aria-label="LessonCloud home">
          <Wordmark variant="light" />
        </Link>
        <div className="learning-site-links">
          <Link href="/#how-it-works">How it works</Link>
          <Link href="/learn/discover">Explore lessons</Link>
        </div>
        <Link className="learning-outline" href="/login?next=/console/learn/create">
          Sign in
          <ArrowUpRight size={17} />
        </Link>
      </nav>
    </header>
  );
}
export function MarketFooter() {
  return (
    <footer className="learning-site-footer public-site-footer">
      <Link href="/">
        <Wordmark variant="dark" />
      </Link>
      <nav aria-label="Footer">
        <Link href="/learn/discover">Public lessons</Link>
        <Link href="/login">Sign in</Link>
        <Link href="/console/learn/create">Workspace</Link>
      </nav>
      <span>Learn through exploration.</span>
    </footer>
  );
}
