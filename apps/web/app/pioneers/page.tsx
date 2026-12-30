import Link from 'next/link';
import {
  ArrowRight,
  ArrowDown,
  Compass,
  Gift,
  MessagesSquare,
  Rocket,
  Sparkles,
  UsersRound,
} from 'lucide-react';
import { MarketHeader, MarketFooter } from '../../components/market-shell';
import {
  PASSPORT_REWARD,
  PIONEER_FLAG_DAYS,
  PIONEER_PLUS_DAYS,
  PIONEER_REMOVE_DAYS,
  PIONEER_WELCOME,
  WORKSHOP_REWARD,
} from '../../lib/pioneers';
import styles from './page.module.css';

const title = 'LessonCloud Pioneers | Early access for teachers and lecturers';
const description =
  'Try new 3D teaching tools in your school, college or university, share feedback and help shape LessonCloud. Explore the benefits and learn how to apply.';
export const metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    type: 'website',
    // Apps keep a copy by address: give a new picture a new file name.
    images: [
      {
        url: '/pioneers/og-pioneers-first-edition.jpg',
        width: 1200,
        height: 630,
        alt: 'Print collage of a rocket, a jet engine, gears, a leaf and classical columns',
      },
    ],
  },
};

const benefits = [
  [UsersRound, 'Host Academy workshops', `Invite educators and track their progress. Earn ${WORKSHOP_REWARD.toLocaleString('en-US')} credits once per workshop when the first attendee completes Day 2.`],
  [
    Gift,
    `${PIONEER_WELCOME.toLocaleString('en-US')} welcome credits`,
    'Receive a one-time grant on approval to build lessons and explore new 3D simulations.',
  ],
  [
    Rocket,
    `${PIONEER_PLUS_DAYS} days of Plus`,
    'If you’re on Free when approved, try Plus at no cost and get ten times the monthly allowance.',
  ],
  [
    Sparkles,
    'Early access',
    'Try new features before their wider release and see how they work with your students.',
  ],
  [
    MessagesSquare,
    'Direct feedback',
    'Tell the product team where students got stuck or which teaching tools you wish you had.',
  ],
  [
    UsersRound,
    'The Pioneer Circle',
    'Meet fellow educators and see who else is bringing 3D into classrooms and lecture halls.',
  ],
] as const;

const steps = [
  [
    'Start your Pioneer Passport',
    'Tell us where you teach (school, college or university), which curriculum or syllabus you follow, and your subjects and years.',
  ],
  [
    'Publish one lesson',
    'Share at least one lesson publicly on Discover so other teachers can explore it. A private link doesn’t count.',
  ],
  [
    'Send your application',
    'Tell us why you want to help shape LessonCloud and agree to a short feedback check-in each month.',
  ],
];

function Apply() {
  return (
    <Link className={styles.apply} href="/workspace/pioneers">
      Open Pioneer application <ArrowRight size={17} />
    </Link>
  );
}

export default function PublicPioneers() {
  return (
    <div className={styles.page}>
      <MarketHeader />
      <main id="main">
        <section className={styles.hero}>
          <img
            src="/pioneers/pioneers-first-edition.webp"
            alt="Print collage of a rocket, a jet engine, gears, a leaf and classical columns"
            fetchPriority="high"
          />
          <div>
            <p className={styles.label}>
              <Compass size={18} /> LessonCloud Pioneers
            </p>
            <h1>
              Help shape <em>LessonCloud.</em>
            </h1>
            <p>
              Join our early access program for school teachers and college and university lecturers. Try new 3D tools with your students. Share what made
              a concept click and help us decide what to build next.
            </p>
            <div className={styles.actions}>
              <Apply />
              <a href="#benefits">
                See benefits <ArrowDown size={16} />
              </a>
            </div>
          </div>
        </section>
        <section className={styles.section} id="benefits">
          <p className={styles.label}>Member benefits</p>
          <h2>What you get as a Pioneer</h2>
          <div className={styles.grid}>
            {benefits.map(([Icon, name, body]) => (
              <article key={name}>
                <span>
                  <Icon size={23} />
                </span>
                <h3>{name}</h3>
                <p>{body}</p>
              </article>
            ))}
            <article className={styles.badge}>
              <img loading="lazy" src="/pioneers/pioneer-badge.webp" width="84" height="84" alt="" />
              <h3>Your Pioneer number</h3>
              <p>A numbered badge recognizes your place among LessonCloud’s early educators.</p>
            </article>
          </div>
        </section>
        <section className={styles.steps}>
          <div>
            <p className={styles.label}>How to apply</p>
            <h2>Start with a lesson you’d teach tomorrow.</h2>
            <p>
              You can apply on the Free plan. Our team reviews each application and sends the decision to your
              workspace notifications.
            </p>
            <Apply />
          </div>
          <ol>
            {steps.map(([name, body], index) => (
              <li key={name}>
                <span>0{index + 1}</span>
                <div>
                  <h3>{name}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className={styles.faq}>
          <h2>Before you apply</h2>
          <div>
            <details>
              <summary>Do I need a complete Passport?</summary>
              <p>
                Only the teaching basics are required to apply. Complete the full Passport to earn{' '}
                {PASSPORT_REWARD.toLocaleString('en-US')} credits once, separate from the welcome grant.
              </p>
            </details>
            <details>
              <summary>What if I already have Plus or Pro?</summary>
              <p>
                You can still apply and receive the welcome credits, numbered badge and early access. The{' '}
                {PIONEER_PLUS_DAYS}-day Plus offer is for Free accounts only.
              </p>
            </details>
            <details>
              <summary>How do I stay active?</summary>
              <p>
                Try new tools and send a short monthly check-in about your classroom experience. After{' '}
                {PIONEER_FLAG_DAYS} days of inactivity, we send a reminder. If you remain inactive for another{' '}
                {PIONEER_REMOVE_DAYS} days, your membership ends.
              </p>
            </details>
            <details>
              <summary>Where can I check my application?</summary>
              <p>
                <Link href="/workspace/pioneers">Open Pioneers in your workspace</Link> to check your status.
                Once approved, the same link opens your Pioneer Circle.
              </p>
            </details>
          </div>
        </section>
      </main>
      <MarketFooter />
    </div>
  );
}
