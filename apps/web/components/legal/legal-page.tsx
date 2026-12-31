import Link from 'next/link';
import type { ReactNode } from 'react';
import { MarketFooter, MarketHeader } from '../market-shell';
import './legal.css';

/** One numbered section of a legal page, with a one-line plain summary above the detail. */
export type LegalSection = { id: string; title: string; summary?: string; body: ReactNode };

export const SUPPORT_EMAIL = 'support@lessoncloud.app';

export function Mail({ subject }: { subject?: string }) {
  const href = `mailto:${SUPPORT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
  return <a href={href}>{SUPPORT_EMAIL}</a>;
}

/** The shared frame for Terms, Privacy and Credits: title, at-a-glance box, contents and sections. */
export function LegalPage({
  kicker,
  title,
  intro,
  updated,
  version,
  glance,
  sections,
  related,
}: {
  kicker: string;
  title: string;
  intro: ReactNode;
  /** Shown as "Last updated"; keep it in step with `version`. */
  updated: string;
  version?: string;
  /** "At a glance": the few points a reader should take away if they read nothing else. */
  glance?: ReactNode[];
  sections: LegalSection[];
  related: { href: string; label: string }[];
}) {
  return (
    <>
      <MarketHeader />
      <div className="legal">
      <main id="main">
        <header className="legal-head">
          <p className="legal-kicker">{kicker}</p>
          <h1>{title}</h1>
          <div className="legal-intro">{intro}</div>
          <p className="legal-meta">
            Last updated {updated}
            {version ? ` · Version ${version}` : ''}
          </p>
        </header>
        <div className="legal-layout">
          <nav className="legal-toc" aria-label="On this page">
            <p>On this page</p>
            <ol>
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.title}</a>
                </li>
              ))}
            </ol>
            <div className="legal-related">
              {related.map((item) => (
                <Link key={item.href} href={item.href}>
                  {item.label}
                </Link>
              ))}
            </div>
          </nav>
          <article className="legal-body">
            {glance && (
              <aside className="legal-glance" aria-label="At a glance">
                <h2>At a glance</h2>
                <ul>
                  {glance.map((point, i) => (
                    <li key={i}>{point}</li>
                  ))}
                </ul>
              </aside>
            )}
            {sections.map((section, i) => (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>
                  <span>{i + 1}.</span> {section.title}
                </h2>
                {section.summary && <p className="legal-summary">{section.summary}</p>}
                {section.body}
              </section>
            ))}
            <footer className="legal-contact">
              <h2>Questions?</h2>
              <p>
                Write to <Mail /> and a person will reply. LessonCloud is developed and operated by
                MotionWave Studios.
              </p>
            </footer>
          </article>
        </div>
      </main>
      </div>
      <MarketFooter />
    </>
  );
}
