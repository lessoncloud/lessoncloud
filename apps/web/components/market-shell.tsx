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
          <Link href="/learn/discover">Explore</Link>
          <Link href="/pioneers">Pioneers</Link>
          <a href="https://academy.lessoncloud.app">Academy</a>
          <Link href="/pricing">Pricing</Link>
          <Link href="/contact">Contact us</Link>
        </div>
        <Link className="learning-outline" href="/login?next=/workspace">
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
        <Link href="/learn/discover?tab=lessons">Lessons</Link>
        <Link href="/pioneers">Pioneers</Link>
        <a href="https://academy.lessoncloud.app">Academy</a>
        <Link href="/pricing">Pricing</Link>
        <Link href="/contact">Contact us</Link>
        <Link href="/login">Sign in</Link>
        <Link href="/workspace">Workspace</Link>
      </nav>
      <span>Learn through exploration.</span>
      <div className="public-site-legal">
        <nav aria-label="Legal">
          <Link href="/terms">Terms of Service</Link>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/credits">Credits</Link>
          <Link href="/brand">Brand</Link>
          <a href="mailto:support@lessoncloud.app">support@lessoncloud.app</a>
        </nav>
        <span>
          © {new Date().getFullYear()} LessonCloud · Developed by MotionWave Studios · 3D models provided by{' '}
          <a href="https://sketchfab.com" target="_blank" rel="noreferrer">
            Sketchfab
          </a>
        </span>
      </div>
    </footer>
  );
}
