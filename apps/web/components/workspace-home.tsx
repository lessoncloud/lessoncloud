'use client';
import {
  curriculumFromPrompt,
  detectFormat,
  LESSON_CONTENT_GENERATION_VERSION,
  parseLessonPrompt,
  topicFromPrompt,
} from '@lessoncloud/types';
import { AiNote } from './ai-note';
import { modelLabPath, experienceGalleryPath } from '../lib/studio-paths';
import { studioTools, ModelLabIcon, ExperienceGalleryIcon } from './studio-tools';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Atom,
  Dna,
  Cog,
  Globe2,
  GraduationCap,
  HeartPulse,
  Leaf,
  Loader2,
  Mic,
  MicOff,
  Mountain,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/session';
import { usePioneer } from '../lib/use-pioneer';
import { PIONEER_PLUS_DAYS, PIONEER_WELCOME, type PioneerMe } from '../lib/pioneers';
import { LoadingState } from './orbit-loader';

const LessonWizard = dynamic(() => import('./lesson-wizard').then((m) => m.LessonWizard), {
  loading: () => <LoadingState variant="block" label="Opening the lesson planner…" />,
});

type Icon = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
type Intent = { intent: 'lesson' | 'model' | 'find' | 'help'; topic: string | null };

const PLACEHOLDERS = [
  'Teach photosynthesis to Class 7 in 40 minutes…',
  'A 3D tour of the human heart for Grade 9…',
  'Gear trains for 2nd-year mechanical engineering…',
  'The cardiac cycle for 1st year MBBS, using my lecture notes…',
  'Protein structure for M.Sc biochemistry, 60 minutes…',
  'ज्वालामुखी पर कक्षा 8 के लिए पाठ…',
];
const LEO_PUBLIC_LABEL = `Leo V${LESSON_CONTENT_GENERATION_VERSION.serviceVersion.split('.')[0]}`;

type Banner = {
  key: string;
  image: string;
  points: string[];
  title: string;
  cta: string;
  /** What the button does: start a lesson from this prompt, open the planner ('lesson'), or go to a path. */
  prompt?: string;
  action?: 'lesson' | (string & {});
  /** Where "Learn more" goes (help by default). */
  more?: string;
  /** A square emblem rather than a wide scene: shown whole instead of filling the art area. */
  emblem?: boolean;
};

const BANNERS: Banner[] = [
  {
    key: '3d-lesson',
    image: '/banners/banner-3d-lesson.webp',
    points: ['Describe the class in one line', 'Pick 3D models in a click', 'Timed outline you can adjust', 'Slides or a document'],
    title: 'Build a 3D lesson in minutes',
    cta: 'Create a lesson',
    action: 'lesson',
  },
  {
    key: 'ai-labels',
    image: '/banners/banner-ai-labels.webp',
    points: ['Labels written for your class', 'Pins placed on the right parts', 'Ask-the-class questions', 'Drag to fine-tune'],
    title: 'AI labels for any 3D model',
    cta: 'Open a 3D model',
    action: modelLabPath,
  },
  {
    key: 'languages',
    image: '/banners/banner-languages.webp',
    points: ['13 languages: Indian, Malay, Indonesian', 'Lessons in your class’s language', 'AI labels that match', 'Just write your request in it'],
    title: 'Teach in your class’s language',
    cta: 'Try a Hindi lesson',
    prompt: 'कक्षा 8 के लिए ज्वालामुखी पर 40 मिनट का पाठ',
  },
  {
    key: 'malay',
    image: '/banners/banner-languages.webp',
    points: ['Plans and slides in Bahasa Melayu', 'AI labels on 3D models in Malay', 'Ask in English, teach in Malay', 'Made for Malaysian classrooms'],
    title: 'Mengajar dalam Bahasa Melayu',
    cta: 'Try a Malay lesson',
    prompt: 'Rainforest ecosystems for Grade 8, 40 minutes, in Bahasa Melayu',
  },
  {
    key: 'indonesian',
    image: '/banners/banner-languages.webp',
    points: ['Plans and slides in Bahasa Indonesia', 'AI labels on 3D models in Indonesian', 'Ask in English, teach in Indonesian', 'Made for Indonesian classrooms'],
    title: 'Mengajar dalam Bahasa Indonesia',
    cta: 'Try an Indonesian lesson',
    prompt: 'How volcanoes form and erupt, for Grade 8, 40 minutes, in Bahasa Indonesia',
  },
];

/** The Pioneers slide: invites, then reports the application, then welcomes the member back. */
function pioneerBanner(me: PioneerMe | undefined): Banner | null {
  if (!me) return null;
  const image = '/pioneers/pioneer-banner.webp';
  if (me.status === 'approved')
    return {
      key: 'pioneer',
      image: '/pioneers/pioneer-badge.webp',
      emblem: true,
      points: ['New features before anyone else', 'Publish & Refill on every lesson', 'A direct line to the team', 'Your number, your badge'],
      title: `Welcome back, Pioneer #${String(me.number ?? 0).padStart(3, '0')}`,
      cta: 'Open the Pioneer Circle',
      action: '/workspace/pioneers',
      more: '/workspace/pioneers',
    };
  if (me.status === 'applied')
    return {
      key: 'pioneer',
      image,
      points: ['✓ Teaching profile answered', '✓ A lesson on Discover', '✓ Application sent', 'We’ll tell you in notifications'],
      title: 'Your Pioneer application is in',
      cta: 'See your application',
      action: '/workspace/pioneers',
      more: '/workspace/pioneers',
    };
  return {
    key: 'pioneer',
    image,
    points: [
      me.basicsDone ? '✓ Teaching profile answered' : 'Answer a few teaching questions',
      me.publicLessons ? '✓ A lesson on Discover' : 'Publish one lesson to Discover',
      `${PIONEER_WELCOME.toLocaleString('en')} welcome credits + ${PIONEER_PLUS_DAYS} days of Plus`,
      'Shape what LessonCloud builds next',
    ],
    title: 'Become a LessonCloud Pioneer',
    cta: me.canApply ? 'Apply now' : 'Finish the steps',
    action: '/workspace/pioneers',
    more: '/workspace/pioneers',
  };
}

const QUICKSTARTS: {
  title: string;
  detail: string;
  subject: string;
  icon: Icon;
  tone: string;
  prompt?: string;
  href?: string;
}[] = [
  { title: 'Photosynthesis', detail: 'Class 7 · 40 min', subject: 'Biology', icon: Leaf, tone: 'green', prompt: 'Photosynthesis for Class 7, 40 minutes' },
  { title: 'The human heart', detail: 'Grade 9 · 45 min', subject: 'Biology', icon: HeartPulse, tone: 'rose', prompt: 'Teach the human heart and how blood flows through it to Grade 9, 45 minutes' },
  { title: 'Gear trains', detail: '2nd-year engineering · 60 min', subject: 'Engineering', icon: Cog, tone: 'slate', prompt: 'Gear trains for 2nd year mechanical engineering, 60 minutes' },
  { title: 'Volcanoes', detail: 'Class 8 · 40 min', subject: 'Geography', icon: Mountain, tone: 'amber', prompt: 'How volcanoes form and erupt, for Class 8, 40 minutes' },
  { title: 'Atoms and molecules', detail: 'Class 9 · 40 min', subject: 'Chemistry', icon: Atom, tone: 'indigo', prompt: 'Atoms and molecules for Class 9, 40 minutes' },
  { title: 'The solar system', detail: 'Class 6 · 30 min', subject: 'Physics', icon: Globe2, tone: 'sky', prompt: 'The solar system for Class 6, 30 minutes' },
  { title: 'The cardiac cycle', detail: '1st year MBBS · 60 min', subject: 'Medicine', icon: HeartPulse, tone: 'rose', prompt: 'The cardiac cycle and heart valves for 1st year MBBS students, 60 minutes' },
  { title: 'DNA replication', detail: 'B.Sc year 2 · 50 min', subject: 'Biology', icon: Dna, tone: 'indigo', prompt: 'DNA replication for 2nd year B.Sc biology, 50 minutes' },
  { title: 'Label a 3D model with AI', detail: 'Pins, notes and questions', subject: '3D Studio', icon: ModelLabIcon, tone: 'violet', href: modelLabPath },
  { title: 'Browse 3D experiences', detail: 'Ready-made models', subject: '3D Studio', icon: ExperienceGalleryIcon, tone: 'teal', href: experienceGalleryPath },
];

function useDictation(onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognition = useRef<{ start(): void; stop(): void } | null>(null);
  const handler = useRef(onText);
  handler.current = onText;
  useEffect(() => {
    const W = window as unknown as Record<string, unknown>;
    const Ctor = (W.SpeechRecognition ?? W.webkitSpeechRecognition) as
      | (new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
          onend: () => void;
          onerror: () => void;
          start(): void;
          stop(): void;
        })
      | undefined;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = navigator.language || 'en-IN';
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (event) => {
      const text = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim();
      if (text) handler.current(text);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recognition.current = r;
    setSupported(true);
    return () => r.stop();
  }, []);
  return {
    supported,
    listening,
    toggle() {
      if (!recognition.current) return;
      if (listening) recognition.current.stop();
      else {
        recognition.current.start();
        setListening(true);
      }
    },
  };
}

export function WorkspaceHome() {
  const router = useRouter();
  const { session } = useSession();
  const firstName = session?.user.fullName?.trim().split(/\s+/)[0] ?? '';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [lesson, setLesson] = useState<string | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const [placeholder, setPlaceholder] = useState(0);
  const [slide, setSlide] = useState(0);
  const pioneer = usePioneer();
  // The Pioneers slide comes first, until a member has seen the Circle.
  const pioneerSlide = pioneerBanner(pioneer.data);
  const banners = pioneerSlide ? [pioneerSlide, ...BANNERS] : BANNERS;
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation((spoken) => setText((current) => (current ? `${current} ${spoken}` : spoken)));

  useEffect(() => {
    const timer = setInterval(() => setPlaceholder((i) => (i + 1) % PLACEHOLDERS.length), 4000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (paused || lesson || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setSlide((i) => (i + 1) % banners.length), 7000);
    return () => clearInterval(timer);
  }, [paused, lesson, banners.length]);
  useEffect(() => {
    const area = box.current;
    if (!area) return;
    const fit = () => {
      area.style.height = 'auto';
      // Grow with the prompt up to four lines, then scroll inside the box.
      const line = parseFloat(getComputedStyle(area).lineHeight) || 23;
      const most = Math.ceil(line * 4 + 18);
      area.style.height = `${Math.min(area.scrollHeight, most)}px`;
      area.style.overflowY = area.scrollHeight > most ? 'auto' : 'hidden';
    };
    fit();
    // Fonts can load after the first measure, and a narrower window wraps more lines.
    const frame = requestAnimationFrame(fit);
    window.addEventListener('resize', fit);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', fit);
    };
  }, [text]);

  function startLesson(prompt: string) {
    setLesson(prompt);
    document.getElementById('main')?.scrollTo({ top: 0 });
  }

  async function submit(prompt = text) {
    const value = prompt.trim();
    if (value.length < 2 || busy) return;
    setBusy(true);
    let routed: Intent = { intent: 'lesson', topic: null };
    try {
      routed = await apiFetch<Intent>('/learning/home/intent', { method: 'POST', body: { prompt: value } });
    } catch {
      // Planning a lesson is the safe default when the router can't be reached.
    }
    setBusy(false);
    if (routed.intent === 'lesson') startLesson(value);
    else if (routed.intent === 'model') router.push(modelLabPath);
    else if (routed.intent === 'find')
      router.push(`/workspace/lessons?q=${encodeURIComponent(routed.topic || value)}`);
    else router.push('/workspace/help');
  }

  const quickstarts = useMemo(() => {
    const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return QUICKSTARTS.filter((item) =>
      words.every((word) => `${item.title} ${item.detail} ${item.subject}`.toLowerCase().includes(word)),
    );
  }, [filter]);

  if (lesson !== null)
    return (
      <div className="home-lesson">
        <header className="home-lesson-bar">
          <button type="button" onClick={() => setLesson(null)}>
            <ArrowLeft size={15} /> Home
          </button>
          {lesson && <LessonSummary prompt={lesson} />}
        </header>
        <div className="home-lesson-body" data-lesson-body="">
          <LessonWizard initialPrompt={lesson} />
        </div>
      </div>
    );

  const banner = banners[slide % banners.length]!;
  const quickActions: { label: string; detail: string; icon: Icon; onClick?: () => void; href?: string }[] = [
    { label: 'Lesson', detail: 'Plan a class step by step', icon: Sparkles, onClick: () => startLesson('') },
    { ...studioTools.model, detail: 'Label a model with AI' },
    { ...studioTools.scene, detail: 'Build a 3D scene or simulation with AI' },
  ];

  return (
    <div className="home">
      <section className="home-hero" aria-labelledby="home-title">
        <h1 id="home-title">
          What shall we teach today{firstName ? `, ${firstName}` : ''}?
        </h1>
        <form
          className={'home-composer' + (busy ? ' is-busy' : '')}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <span className="home-orb" aria-hidden />
          <div className="home-plus">
            <button
              type="button"
              aria-label="More options"
              aria-expanded={plusOpen}
              onClick={() => setPlusOpen((open) => !open)}
            >
              <Plus size={19} />
            </button>
            {plusOpen && (
              <div className="home-plus-menu" role="menu" onMouseLeave={() => setPlusOpen(false)}>
                <button type="button" role="menuitem" onClick={() => { setPlusOpen(false); startLesson(''); }}>
                  <Sparkles size={15} /> Step-by-step lesson planner
                </button>
                <Link role="menuitem" href="/workspace/sources">
                  <GraduationCap size={15} /> Add a source (PDF, slides, notes)
                </Link>
                <Link role="menuitem" href={modelLabPath}>
                  <ModelLabIcon size={15} /> Start from a 3D model
                </Link>
              </div>
            )}
          </div>
          <textarea
            ref={box}
            rows={1}
            value={text}
            maxLength={2000}
            aria-label="Describe the lesson you want"
            placeholder={PLACEHOLDERS[placeholder]}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit();
              }
            }}
          />
          <span
            className="home-badge"
            title={`Lesson content service ${LESSON_CONTENT_GENERATION_VERSION.serviceVersion}`}
          >
            {LEO_PUBLIC_LABEL}
          </span>
          {dictation.supported && (
            <button
              type="button"
              className={'home-mic' + (dictation.listening ? ' is-on' : '')}
              aria-label={dictation.listening ? 'Stop dictation' : 'Dictate'}
              aria-pressed={dictation.listening}
              onClick={dictation.toggle}
            >
              {dictation.listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
          )}
          <button type="submit" className="home-send" aria-label="Send" disabled={busy || text.trim().length < 2}>
            {busy ? <Loader2 size={18} className="studio-ai-spin" /> : <ArrowUp size={18} />}
          </button>
        </form>
        <p className="home-hint" aria-live="polite">
          {busy ? 'Reading your request…' : 'Name a topic and a class. Press Enter to start.'}
        </p>
        <AiNote className="home-ai-note" />
      </section>

      <nav className="home-actions" aria-label="Quick actions">
        {quickActions.map((item) =>
          item.href ? (
            <Link key={item.label} href={item.href}>
              <span>
                <item.icon size={22} strokeWidth={1.6} />
              </span>
              <strong>{item.label}</strong>
              <small>{item.detail}</small>
            </Link>
          ) : (
            <button key={item.label} type="button" onClick={item.onClick}>
              <span>
                <item.icon size={22} strokeWidth={1.6} />
              </span>
              <strong>{item.label}</strong>
              <small>{item.detail}</small>
            </button>
          ),
        )}
      </nav>

      <section
        className="home-banner"
        aria-roledescription="carousel"
        aria-label="What’s new"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
      >
        <div className="home-banner-card" key={banner.key} aria-live="polite">
          <ul>
            {banner.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <div className="home-banner-main">
            <h2>{banner.title}</h2>
            <div>
              <button
                type="button"
                className="home-banner-cta"
                onClick={() =>
                  banner.prompt
                    ? startLesson(banner.prompt)
                    : !banner.action || banner.action === 'lesson'
                      ? startLesson('')
                      : router.push(banner.action)
                }
              >
                {banner.cta}
              </button>
              <Link href={banner.more ?? '/workspace/help'} className="home-banner-more">
                Learn more
              </Link>
            </div>
          </div>
          <img
            src={banner.image}
            alt=""
            className={banner.emblem ? 'home-banner-art home-banner-art--emblem' : 'home-banner-art'}
          />
        </div>
        <div className="home-dots" role="tablist" aria-label="Choose a banner">
          {banners.map((item, index) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={index === slide % banners.length}
              aria-label={item.title}
              onClick={() => setSlide(index)}
            />
          ))}
        </div>
      </section>

      <section className="home-quick" aria-labelledby="quickstarts-title">
        <h2 id="quickstarts-title">Quickstarts</h2>
        <label className="home-quick-search">
          <Search size={16} aria-hidden />
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Search quickstarts…"
            aria-label="Search quickstarts"
          />
        </label>
        <div className="home-quick-grid">
          {quickstarts.map((item) => {
            const body = (
              <>
                <span className={`home-quick-art tone-${item.tone}`}>
                  <item.icon size={30} strokeWidth={1.4} />
                </span>
                <span className="home-quick-text">
                  <small>{item.subject}</small>
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                </span>
              </>
            );
            return item.href ? (
              <Link key={item.title} href={item.href} className="home-quick-card">
                {body}
              </Link>
            ) : (
              <button
                key={item.title}
                type="button"
                className="home-quick-card"
                onClick={() => startLesson(item.prompt!)}
              >
                {body}
              </button>
            );
          })}
          {!quickstarts.length && <p className="home-quick-empty">No quickstarts match “{filter}”.</p>}
        </div>
      </section>
    </div>
  );
}


const LANGUAGE_NAMES: Record<string, string> = {
  hi: 'Hindi', or: 'Odia', bn: 'Bengali', ta: 'Tamil', te: 'Telugu', mr: 'Marathi', kn: 'Kannada',
  gu: 'Gujarati', ml: 'Malayalam', pa: 'Punjabi', id: 'Indonesian', ms: 'Malay',
};

/** The request as a short topic plus its attributes (class, subject, board, chapter, length…). */
function LessonSummary({ prompt }: { prompt: string }) {
  const topic = topicFromPrompt(prompt);
  const parsed = parseLessonPrompt(prompt);
  const curriculum = curriculumFromPrompt(prompt);
  const format = detectFormat(prompt);
  const chips = [
    parsed.audience,
    curriculum?.subject,
    curriculum?.board,
    curriculum?.chapter ? `Chapter ${curriculum.chapter}` : undefined,
    curriculum?.textbook,
    parsed.minutes ? `${parsed.minutes} min` : undefined,
    format ? (format === 'presentation' ? 'Presentation' : 'Document') : undefined,
    parsed.language && parsed.language !== 'en' ? (LANGUAGE_NAMES[parsed.language] ?? parsed.language) : undefined,
  ].filter((chip): chip is string => !!chip && chip.toLowerCase() !== topic.toLowerCase());
  return (
    <div className="home-lesson-summary" title={prompt}>
      <Sparkles size={14} aria-hidden />
      <span className="home-lesson-topic">
        Planning <strong>{topic}</strong>
      </span>
      {chips.length > 0 && (
        <ul className="home-lesson-chips" aria-label="Lesson details">
          {chips.map((chip) => (
            <li key={chip}>{chip}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
