import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { BrandLogo } from './brand-logo';
import { MarketLinks } from './market-links';
import './market-shell.css';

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
    <header className="site-header">
      <nav aria-label="Main navigation">
        <Link href="/" aria-label="LessonCloud home">
          <Wordmark variant="light" />
        </Link>
        <MarketLinks />
        <Link className="site-signin" href="/login?next=/workspace">
          Sign in
          <ArrowUpRight size={17} />
        </Link>
      </nav>
    </header>
  );
}
export function MarketFooter() {
  return (
    <footer className="site-footer">
      <div>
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
        </nav>
        <span className="site-tagline">Learn through exploration.</span>
        <div className="site-legal">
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
      </div>
    </footer>
  );
}
