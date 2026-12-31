'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Box, ChevronLeft, ChevronRight, Coins, Glasses, Languages, Orbit, Sparkles, Zap } from 'lucide-react';
import { NewYearWish } from './new-year-wish';
import { SaturnDemo } from './saturn-demo';

/** How long each slide stays before the next one, unless the visitor is using it. */
const SLIDE_MS = 9000;

type Slide = {
  key: string;
  kicker: string;
  icon: ReactNode;
  title: [string, string];
  body: string;
  primary: { label: string; href?: string; prompt?: string };
  secondary?: { label: string; href: string };
  visual: ReactNode;
};

/**
 * The landing page's opening banners: one idea each, with something to try on the right.
 * They advance on their own and stop as soon as the visitor points at, focuses or touches them.
 */
export function LandingHero({ onPrompt, newYear }: { onPrompt: (prompt: string) => void; newYear?: boolean }) {
  // Start in English on the server, then switch to the visitor's region once in the browser.
  const [lang, setLang] = useState(0);
  useEffect(() => setLang(guessLanguage()), []);
  const language = (LANGS[lang] ?? LANGS[0]).english;
  const moonLesson = 'Teach the phases of the Moon to Class 5';

  const wish: Slide = {
    key: 'new-year',
    kicker: 'One more trip around the sun',
    icon: <Orbit size={18} />,
    title: ['Happy', 'New Year.'],
    body: 'Here’s to curious classrooms, and the teachers who make them. What will your class explore in 2027?',
    primary: { label: 'Create a 3D Lesson', href: '#plan' },
    secondary: { label: 'Explore lessons', href: '/learn/discover?tab=lessons' },
    visual: <NewYearWish />,
  };
  const slides: Slide[] = [
    ...(newYear ? [wish] : []),
    {
      key: 'mission',
      kicker: 'Our mission',
      icon: <Orbit size={18} />,
      title: ['3D in Every', 'Classroom.'],
      body: 'Turn a planet, look inside a heart or take apart a machine. Create 3D lessons your students can explore from every angle, in schools, colleges and universities.',
      primary: { label: 'Create a 3D Lesson', href: '#plan' },
      secondary: { label: 'Explore lessons', href: '/learn/discover?tab=lessons' },
      visual: <SaturnDemo />,
    },
    {
      key: 'languages',
      kicker: '13 languages',
      icon: <Languages size={18} />,
      title: ['Teach in Their', 'Own Words.'],
      body: 'Plans, slides and 3D labels in Hindi, Bahasa Melayu, Bahasa Indonesia, Tamil, Bengali and more. Ask in English, teach in the language your class thinks in.',
      primary: language
        ? { label: `Plan a${/^[AEIOU]/.test(language) ? 'n' : ''} ${language} lesson`, prompt: `${moonLesson} in ${language}, 30 minutes.` }
        : { label: 'Plan a lesson', prompt: `${moonLesson}, 30 minutes.` },
      secondary: { label: 'Learn in Academy', href: 'https://academy.lessoncloud.app/docs' },
      visual: <LanguageDemo lang={lang} setLang={setLang} />,
    },
    {
      key: 'simulation',
      kicker: 'Build Simulation',
      icon: <Zap size={18} />,
      title: ['Ask. It', 'Simulates.'],
      body: 'Describe a circuit, a water tank or an orbit, and AI builds a working simulation with sliders, switches and live readings. Then ask it to change anything.',
      primary: { label: 'Build a simulation', href: '/workspace/scene-builder' },
      secondary: { label: 'Learn in Academy', href: 'https://academy.lessoncloud.app/docs/scene-builder' },
      visual: <CircuitDemo />,
    },
    {
      key: 'xr',
      kicker: 'VR and AR',
      icon: <Glasses size={18} />,
      title: ['Step Inside', 'the Lesson.'],
      body: 'Open any model or simulation in a headset, in a Cardboard viewer, or on the desk through a phone camera. No app to install.',
      primary: { label: 'Try a 3D model', href: '/learn/discover' },
      visual: <XRDemo />,
    },
    {
      key: 'ai',
      kicker: 'Your materials first',
      icon: <Sparkles size={18} />,
      title: ['A Draft in', 'Minutes.'],
      body: 'One line about your class, or your own notes and papers, becomes a timed plan with 3D moments and questions. You edit it, you decide what to share.',
      primary: { label: 'Create a 3D Lesson', href: '#plan' },
      visual: <DraftDemo />,
    },
    {
      key: 'refill',
      kicker: 'LessonCloud Pioneers',
      icon: <Coins size={18} />,
      title: ['Share It.', 'Get It Back.'],
      body: 'Publish a lesson to Discover and the credits it used come back to you. Join the Pioneers to shape what we build next, with 30,000 welcome credits and 60 days of Plus.',
      primary: { label: 'Become a Pioneer', href: '/pioneers' },
      secondary: { label: 'See plans', href: '/pricing' },
      visual: <RefillDemo />,
    },
  ];

  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const [reduced, setReduced] = useState(false);
  const touchX = useRef<number | null>(null);
  const count = slides.length;
  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (held || reduced) return;
    const timer = window.setTimeout(() => go(index + 1), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [index, held, reduced, go]);

  const slide = slides[index] ?? slides[0]!;
  const primary = slide.primary;
  return (
    <section
      className="universe hero-slides"
      id="platform"
      aria-roledescription="carousel"
      aria-label="What LessonCloud does"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHeld(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') go(index + 1);
        if (event.key === 'ArrowLeft') go(index - 1);
      }}
      onTouchStart={(event) => {
        setHeld(true);
        touchX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchX.current;
        const end = event.changedTouches[0]?.clientX;
        touchX.current = null;
        if (start == null || end == null || Math.abs(end - start) < 50) return;
        go(end < start ? index + 1 : index - 1);
      }}
    >
      <div
        className="invitation"
        key={slide.key}
        role="group"
        aria-roledescription="slide"
        aria-label={`${index + 1} of ${count}`}
      >
        <p className="kicker">
          {slide.icon} {slide.kicker}
        </p>
        {index === 0 ? (
          <h1>
            {slide.title[0]} <span>{slide.title[1]}</span>
          </h1>
        ) : (
          <h2 className="hero-title">
            {slide.title[0]} <span>{slide.title[1]}</span>
          </h2>
        )}
        <p>{slide.body}</p>
        <div className="choices">
          {primary.prompt ? (
            <button type="button" className="primary" onClick={() => onPrompt(primary.prompt!)}>
              {primary.label} <ArrowRight size={18} />
            </button>
          ) : primary.href?.startsWith('#') ? (
            <a className="primary" href={primary.href}>
              {primary.label} <ArrowRight size={18} />
            </a>
          ) : (
            <Link className="primary" href={primary.href ?? '#plan'}>
              {primary.label} <ArrowRight size={18} />
            </Link>
          )}
          {slide.secondary && <Link href={slide.secondary.href}>{slide.secondary.label}</Link>}
        </div>
      </div>
      <div className="hero-visual" key={`${slide.key}-visual`}>
        {slide.visual}
      </div>
      <div className="hero-nav">
        <button type="button" aria-label="Previous" onClick={() => go(index - 1)}>
          <ChevronLeft size={18} />
        </button>
        <div role="tablist" aria-label="Choose a banner">
          {slides.map((item, i) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={item.kicker}
              className={i === index ? 'on' : undefined}
              onClick={() => go(i)}
            >
              {i === index && !held && !reduced && <i style={{ animationDuration: `${SLIDE_MS}ms` }} />}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Next" onClick={() => go(index + 1)}>
          <ChevronRight size={18} />
        </button>
      </div>
    </section>
  );
}

/* ---------- Slide visuals: small things to try, drawn in SVG so they stay sharp and light. ---------- */

const LANGS = [
  { code: 'en', name: 'English', english: '', sun: 'Sun', earth: 'Earth', moon: 'Moon' },
  { code: 'hi', name: 'हिन्दी', english: 'Hindi', sun: 'सूर्य', earth: 'पृथ्वी', moon: 'चंद्रमा' },
  { code: 'ms', name: 'Melayu', english: 'Malay', sun: 'Matahari', earth: 'Bumi', moon: 'Bulan' },
  { code: 'id', name: 'Indonesia', english: 'Indonesian', sun: 'Matahari', earth: 'Bumi', moon: 'Bulan' },
  { code: 'ta', name: 'தமிழ்', english: 'Tamil', sun: 'சூரியன்', earth: 'பூமி', moon: 'நிலா' },
  { code: 'bn', name: 'বাংলা', english: 'Bengali', sun: 'সূর্য', earth: 'পৃথিবী', moon: 'চাঁদ' },
] as const;

/** Time zones whose classrooms most often teach in one of the languages above. */
const ZONE_LANG: Record<string, string> = {
  'Asia/Kolkata': 'hi',
  'Asia/Calcutta': 'hi',
  'Asia/Kuala_Lumpur': 'ms',
  'Asia/Kuching': 'ms',
  'Asia/Jakarta': 'id',
  'Asia/Pontianak': 'id',
  'Asia/Makassar': 'id',
  'Asia/Jayapura': 'id',
  'Asia/Dhaka': 'bn',
};

/**
 * The visitor's likely teaching language, read in the browser only (nothing is sent anywhere):
 * a browser language we offer wins, then the time zone's region, then English.
 */
function guessLanguage(): number {
  const offered = (code: string) => LANGS.findIndex((item) => item.code === code);
  for (const tag of navigator.languages ?? [navigator.language]) {
    const index = offered(tag.toLowerCase().split('-')[0] ?? '');
    if (index > 0) return index;
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const fromZone = ZONE_LANG[zone];
  return fromZone ? Math.max(0, offered(fromZone)) : 0;
}

function LanguageDemo({ lang, setLang }: { lang: number; setLang: (index: number) => void }) {
  const words = LANGS[lang] ?? LANGS[0];
  return (
    <figure className="hero-demo">
      <svg viewBox="0 0 600 380" role="img" aria-label={`Sun, Earth and Moon labelled in ${words.name}`}>
        <defs>
          <radialGradient id="ld-sun">
            <stop offset="0" stopColor="#fff6c8" />
            <stop offset=".55" stopColor="#ffc24a" />
            <stop offset="1" stopColor="#ff8a2a" />
          </radialGradient>
          <radialGradient id="ld-earth" cx=".35" cy=".3">
            <stop offset="0" stopColor="#9fe0ff" />
            <stop offset="1" stopColor="#2f5fd0" />
          </radialGradient>
        </defs>
        <circle cx="170" cy="190" r="150" fill="#ffb54a" opacity=".08" />
        <circle cx="170" cy="190" r="70" fill="url(#ld-sun)" />
        <ellipse cx="170" cy="190" rx="300" ry="90" fill="none" stroke="#8e88ff" strokeDasharray="3 7" opacity=".55" />
        <g className="ld-orbit">
          <circle cx="440" cy="190" r="30" fill="url(#ld-earth)" />
          <circle cx="510" cy="150" r="11" fill="#e6e3f7" />
          <g className="ld-tag" key={`${lang}-e`}>
            <rect x="388" y="236" width="104" height="30" rx="15" fill="#fff" />
            <text x="440" y="256" textAnchor="middle">{words.earth}</text>
          </g>
          <g className="ld-tag" key={`${lang}-m`}>
            <rect x="466" y="98" width="88" height="28" rx="14" fill="#fff" />
            <text x="510" y="117" textAnchor="middle">{words.moon}</text>
          </g>
        </g>
        <g className="ld-tag" key={`${lang}-s`}>
          <rect x="112" y="282" width="116" height="32" rx="16" fill="#fff" />
          <text x="170" y="303" textAnchor="middle">{words.sun}</text>
        </g>
      </svg>
      <figcaption className="hero-chips" aria-label="Label language">
        {LANGS.map((item, i) => (
          <button key={item.code} type="button" aria-pressed={i === lang} onClick={() => setLang(i)} lang={item.code}>
            {item.name}
          </button>
        ))}
      </figcaption>
    </figure>
  );
}

function CircuitDemo() {
  const [closed, setClosed] = useState(true);
  const [bulbs, setBulbs] = useState(1);
  // Same battery, bulbs in series: each extra bulb halves, then thirds, the current and the glow.
  const current = closed ? 1.5 / bulbs : 0;
  const glow = closed ? 1 / bulbs : 0;
  const xs = bulbs === 1 ? [300] : [250, 350];
  return (
    <figure className="hero-demo">
      <svg viewBox="0 0 600 380" role="img" aria-label={`A series circuit with ${bulbs} bulb${bulbs > 1 ? 's' : ''}, switch ${closed ? 'closed' : 'open'}`}>
        <rect x="90" y="70" width="420" height="230" rx="22" fill="none" stroke="#c98b4f" strokeWidth="7" />
        {closed && (
          <rect
            x="90" y="70" width="420" height="230" rx="22" fill="none" stroke="#ffe2a8" strokeWidth="4"
            strokeDasharray="2 22" strokeLinecap="round" className="cd-flow"
            style={{ animationDuration: `${1.4 * bulbs}s` }}
          />
        )}
        {/* battery */}
        <rect x="58" y="150" width="64" height="70" rx="8" fill="#232a55" stroke="#8e88ff" strokeWidth="2" />
        <rect x="76" y="140" width="28" height="10" rx="3" fill="#8e88ff" />
        <text x="90" y="192" textAnchor="middle" className="cd-label">9 V</text>
        {/* switch */}
        <g transform="translate(470 185)">
          <rect x="-26" y="-34" width="52" height="68" fill="#1b1f45" />
          <circle cy="-24" r="5" fill="#ccc" />
          <circle cy="24" r="5" fill="#ccc" />
          <line x1="0" y1="24" x2={closed ? 0 : 26} y2={closed ? -24 : -14} stroke="#e8e8f2" strokeWidth="6" strokeLinecap="round" className="cd-lever" />
        </g>
        {/* bulbs */}
        {xs.map((x) => (
          <g key={x} transform={`translate(${x} 70)`}>
            <circle r="56" fill="#ffd166" opacity={0.35 * glow} />
            <circle r="24" fill={glow ? `rgba(255, 214, 102, ${0.35 + 0.65 * glow})` : '#3a3f6b'} stroke="#ffe9b0" strokeWidth="2" />
            <rect x="-10" y="20" width="20" height="14" rx="3" fill="#9aa0c0" />
          </g>
        ))}
        <text x="300" y="250" textAnchor="middle" className="cd-meter">{current.toFixed(2)} A</text>
        <text x="300" y="272" textAnchor="middle" className="cd-label">current</text>
      </svg>
      <figcaption className="hero-chips">
        <button type="button" onClick={() => setClosed((v) => !v)}>
          {closed ? 'Open the switch' : 'Close the switch'}
        </button>
        <button type="button" onClick={() => setBulbs((n) => (n === 1 ? 2 : 1))}>
          {bulbs === 1 ? '“Add a second bulb”' : '“Back to one bulb”'}
        </button>
      </figcaption>
    </figure>
  );
}

function XRDemo() {
  const [turn, setTurn] = useState({ x: -18, y: 32 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<'vr' | 'ar'>('vr');
  return (
    <figure className="hero-demo">
      <div
        className={`xd-stage xd-${mode}`}
        role="img"
        aria-label="A cube you can drag to turn"
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const from = drag.current;
          if (!from) return;
          setTurn((t) => ({ x: Math.max(-70, Math.min(70, t.x - (event.clientY - from.y) * 0.5)), y: t.y + (event.clientX - from.x) * 0.5 }));
          drag.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <div className="xd-floor" />
        <div className="xd-cube" style={{ transform: `rotateX(${turn.x}deg) rotateY(${turn.y}deg)` }}>
          {['front', 'back', 'left', 'right', 'top', 'bottom'].map((face) => (
            <span key={face} className={`xd-face xd-${face}`} />
          ))}
        </div>
        <p className="xd-hint">
          <Box size={14} /> Drag to turn it
        </p>
      </div>
      <figcaption className="hero-chips">
        <button type="button" aria-pressed={mode === 'vr'} onClick={() => setMode('vr')}>
          In a headset
        </button>
        <button type="button" aria-pressed={mode === 'ar'} onClick={() => setMode('ar')}>
          On the desk (AR)
        </button>
      </figcaption>
    </figure>
  );
}

const DRAFT_STEPS = [
  ['5 min', 'Hook: why does the Moon change shape?'],
  ['10 min', '3D: turn the Earth and Moon, watch the lit half'],
  ['10 min', 'Predict: what does a new Moon look like?'],
  ['5 min', 'Check: three quick questions'],
] as const;

function DraftDemo() {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= DRAFT_STEPS.length) return;
    const timer = window.setTimeout(() => setShown((n) => n + 1), shown === 0 ? 700 : 900);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return (
    <figure className="hero-demo">
      <div className="dd-card">
        <p className="dd-ask">
          <Sparkles size={15} /> <span>Phases of the Moon for Class 5, 30 minutes</span>
        </p>
        <ol>
          {DRAFT_STEPS.slice(0, shown).map(([time, text]) => (
            <li key={text}>
              <b>{time}</b>
              <span>{text}</span>
            </li>
          ))}
        </ol>
        {shown < DRAFT_STEPS.length ? (
          <p className="dd-busy">Writing the plan…</p>
        ) : (
          <button type="button" className="dd-again" onClick={() => setShown(0)}>
            Write it again
          </button>
        )}
      </div>
    </figure>
  );
}

function RefillDemo() {
  const used = 4200;
  const [published, setPublished] = useState(false);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const target = published ? used : 0;
    if (shown === target) return;
    const timer = window.setTimeout(() => setShown((n) => (n < target ? Math.min(target, n + 300) : Math.max(target, n - 600))), 30);
    return () => window.clearTimeout(timer);
  }, [published, shown]);
  return (
    <figure className="hero-demo">
      <div className="rd-card">
        <p className="rd-title">Photosynthesis · Class 9</p>
        <dl>
          <div>
            <dt>Credits this lesson used</dt>
            <dd>{used.toLocaleString('en-IN')}</dd>
          </div>
          <div>
            <dt>Coming back to you</dt>
            <dd className="rd-back">+{shown.toLocaleString('en-IN')}</dd>
          </div>
        </dl>
        <div className="rd-bar">
          <i style={{ width: `${(shown / used) * 100}%` }} />
        </div>
        <button type="button" aria-pressed={published} onClick={() => setPublished((v) => !v)}>
          {published ? 'Published on Discover ✓' : 'Publish to Discover'}
        </button>
        <p className="rd-note">{published ? 'Arrives after a 14-day hold.' : 'Lessons start private.'}</p>
        <Link href="/pioneers" className="rd-pioneer">
          <img src="/pioneers/pioneer-badge.webp" alt="" />
          <span>
            <b>Pioneer welcome</b>
            30,000 credits and 60 days of Plus, once you’re approved.
          </span>
          <ArrowRight size={15} />
        </Link>
      </div>
    </figure>
  );
}
