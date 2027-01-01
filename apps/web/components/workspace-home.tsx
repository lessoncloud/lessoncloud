'use client';
import {
  LESSON_CONTENT_GENERATION_VERSION,
} from '@lessoncloud/types';
import { AiNote } from './ai-note';
import { ChatHistory, chatPath, STATUS_LABEL, useSessions, when } from './chat-history';
import { buildSimulationPath, experienceGalleryPath, modelLabPath, simulationBuilderPath } from '../lib/studio-paths';
import { studioTools, ModelLabIcon, ExperienceGalleryIcon } from './studio-tools';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  ArrowUp,
  GraduationCap,
  Loader2,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { createLessonPath } from '../lib/workspace-nav';
import { promptIntent, simulationRequest } from '@lessoncloud/types';
import { orderQuickstarts, quickstartLevels, type QuickstartLevel } from '../lib/quickstarts';
import { CardsSkeleton } from './skeletons';
import { NotificationAsk } from './notification-ask';
import { FirstVisitWelcome } from './welcome-video';
import { useSession } from '../lib/session';
import { usePioneer } from '../lib/use-pioneer';
import { PIONEER_PLUS_DAYS, PIONEER_WELCOME, type PioneerMe } from '../lib/pioneers';

type Icon = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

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

/** The two studio tools, kept at the end of the templates. */
const STUDIO_CARDS: { title: string; detail: string; icon: Icon; tone: string; href: string }[] = [
  { title: 'Label a 3D model with AI', detail: 'Pins, notes and questions', icon: ModelLabIcon, tone: 'violet', href: modelLabPath },
  { title: 'Browse 3D experiences', detail: 'Ready-made models', icon: ExperienceGalleryIcon, tone: 'teal', href: experienceGalleryPath },
];
const QUICKSTART_BATCH = 12;
type QuickstartGroup = 'you' | 'school' | 'higher';
const QUICKSTART_GROUPS: { value: QuickstartGroup; label: string; levels: QuickstartLevel[] | null }[] = [
  { value: 'you', label: 'For you', levels: null },
  { value: 'school', label: 'School', levels: ['middle', 'upper'] },
  { value: 'higher', label: 'College and university', levels: ['higher'] },
];

export function WorkspaceHome() {
  const router = useRouter();
  const { session } = useSession();
  const firstName = session?.user.fullName?.trim().split(/\s+/)[0] ?? '';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [placeholder, setPlaceholder] = useState(0);
  const [slide, setSlide] = useState(0);
  const pioneer = usePioneer();
  // The Pioneers slide comes first, until a member has seen the Circle.
  const pioneerSlide = pioneerBanner(pioneer.data);
  const banners = pioneerSlide ? [pioneerSlide, ...BANNERS] : BANNERS;
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState('');
  const [group, setGroup] = useState<QuickstartGroup>('you');
  const [quickLimit, setQuickLimit] = useState(QUICKSTART_BATCH);
  const box = useRef<HTMLTextAreaElement>(null);
  // The top bar's Chat history button opens the drawer here.
  const historyOpen = useSearchParams().get('history') === '1';
  const showHistory = (open: boolean) => router.replace(open ? '/workspace?history=1' : '/workspace', { scroll: false });
  const recent = useSessions().data?.sessions.slice(0, 4) ?? [];

  useEffect(() => {
    const timer = setInterval(() => setPlaceholder((i) => (i + 1) % PLACEHOLDERS.length), 4000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setSlide((i) => (i + 1) % banners.length), 7000);
    return () => clearInterval(timer);
  }, [paused, banners.length]);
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

  /** Opens the full-screen lesson workspace, where Leo reads the prompt and answers. */
  function startLesson(prompt: string) {
    setBusy(true);
    const value = prompt.trim();
    // A clear request for a simulation is built in the Scene Builder, not planned as a lesson.
    const { intent, sure } = promptIntent(value);
    if (value && sure && intent === 'simulation')
      return router.push(simulationRequest(value)?.topic ? buildSimulationPath(value) : simulationBuilderPath);
    router.push(createLessonPath + (value ? `?prompt=${encodeURIComponent(value)}` : ''));
  }
  function submit() {
    if (text.trim().length >= 2 && !busy) startLesson(text);
  }

  // "For you" follows the teaching profile; a search looks through every level.
  const profile = pioneer.data?.profile;
  const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  const templates = useMemo(() => {
    const own = quickstartLevels(profile);
    const levels = group === 'you' ? own : QUICKSTART_GROUPS.find((g) => g.value === group)!.levels;
    const first = orderQuickstarts(levels, profile?.subjects);
    return { first, all: [...first, ...orderQuickstarts(null, profile?.subjects).filter((t) => !first.includes(t))] };
  }, [group, profile]);
  const found = words.length
    ? templates.all.filter((t) => matches(`${t.title} ${t.detail} ${t.subject} ${t.prompt}`))
    : templates.first;
  const quickstarts = found.slice(0, quickLimit);
  const studioCards = STUDIO_CARDS.filter((card) => matches(`${card.title} ${card.detail} 3D Studio`));

  const banner = banners[slide % banners.length]!;
  const quickActions: { label: string; detail: string; icon: Icon; onClick?: () => void; href?: string }[] = [
    { label: 'Lesson', detail: 'Plan a class step by step', icon: Sparkles, onClick: () => startLesson('') },
    { ...studioTools.model, label: '3D Models', detail: 'Label a model with AI' },
    { ...studioTools.scene, detail: 'Build a 3D simulation with AI' },
  ];

  return (
    <div className="home">
      <FirstVisitWelcome />
      <NotificationAsk />
      <section className="home-hero" aria-labelledby="home-title">
        <h1 id="home-title">
          What shall we teach today{firstName ? `, ${firstName}` : ''}?
        </h1>
        <form
          className={'home-composer' + (busy ? ' is-busy' : '')}
          onSubmit={(event) => {
            event.preventDefault();
            submit();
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
                <Link
                  role="menuitem"
                  href={createLessonPath + '?attach=sources'}
                  onClick={() => sessionStorage.setItem('void-start-prompt', text.slice(0, 2000))}
                >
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
                submit();
              }
            }}
          />
          <span
            className="home-badge"
            title={`Lesson content service ${LESSON_CONTENT_GENERATION_VERSION.serviceVersion}`}
          >
            {LEO_PUBLIC_LABEL}
          </span>
          <button type="submit" className="home-send" aria-label="Send" disabled={busy || text.trim().length < 2}>
            {busy ? <Loader2 size={18} className="studio-ai-spin" /> : <ArrowUp size={18} />}
          </button>
        </form>
        <p className="home-hint" aria-live="polite">
          {busy ? 'Opening Leo…' : 'Name a topic and a class. Press Enter to start.'}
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

      {recent.length ? (
        <section className="home-recent" aria-labelledby="recent-title">
          <header>
            <h2 id="recent-title">Recent chats</h2>
            <button type="button" onClick={() => showHistory(true)}>
              See all
            </button>
          </header>
          <ul>
            {recent.map((item) => (
              <li key={item.id}>
                <Link href={chatPath(item)}>
                  <strong>{item.title}</strong>
                  <span>{item.detail ?? (item.kind === 'chat' ? 'Agent chat' : 'Lesson')}</span>
                  <small data-status={item.status}>
                    {item.status ? <b>{STATUS_LABEL[item.status]}</b> : null}
                    <time dateTime={item.updatedAt}>{when(item.updatedAt)}</time>
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {historyOpen ? (
        <ChatHistory
          current=""
          onOpen={(item) => router.push(chatPath(item))}
          onClose={() => showHistory(false)}
          onDeleted={() => undefined}
        />
      ) : null}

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
        <header>
          <h2 id="quickstarts-title">Quickstarts</h2>
          <div role="group" aria-label="Level">
            {QUICKSTART_GROUPS.map((g) => (
              <button
                key={g.value}
                type="button"
                aria-pressed={group === g.value}
                onClick={() => {
                  setGroup(g.value);
                  setQuickLimit(QUICKSTART_BATCH);
                }}
              >
                {g.label}
              </button>
            ))}
          </div>
        </header>
        <label className="home-quick-search">
          <Search size={16} aria-hidden />
          <input
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setQuickLimit(QUICKSTART_BATCH);
            }}
            placeholder="Search all quickstarts…"
            aria-label="Search all quickstarts"
          />
        </label>
        {pioneer.isPending ? (
          // The profile decides which templates fit, so wait for it rather than swap the cards.
          <CardsSkeleton label="Loading quickstarts…" count={8} grid="home-quick-grid" />
        ) : (
          <div className="home-quick-grid">
            {quickstarts.map((item) => (
              <button
                key={item.slug}
                type="button"
                className="home-quick-card"
                onClick={() => startLesson(item.prompt)}
              >
                <span className="home-quick-art">
                  <img src={`/quickstarts/${item.slug}.webp`} alt="" width={640} height={360} loading="lazy" decoding="async" />
                </span>
                <span className="home-quick-text">
                  <small>{item.subject}</small>
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                </span>
              </button>
            ))}
            {quickstarts.length === found.length &&
              studioCards.map((card) => (
                <Link key={card.title} href={card.href} className="home-quick-card">
                  <span className={`home-quick-art tone-${card.tone}`}>
                    <card.icon size={30} strokeWidth={1.4} />
                  </span>
                  <span className="home-quick-text">
                    <small>3D Studio</small>
                    <strong>{card.title}</strong>
                    <span>{card.detail}</span>
                  </span>
                </Link>
              ))}
            {!found.length && !studioCards.length && (
              <p className="home-quick-empty">No quickstarts match “{filter}”.</p>
            )}
          </div>
        )}
        {!pioneer.isPending && quickstarts.length < found.length && (
          <button type="button" className="home-quick-more" onClick={() => setQuickLimit(quickLimit + QUICKSTART_BATCH)}>
            Show more
          </button>
        )}
      </section>
    </div>
  );
}
