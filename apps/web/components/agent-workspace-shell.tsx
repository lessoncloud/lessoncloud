'use client';
import Link from 'next/link';
import { LessonDialog } from './lesson-dialog';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Activity,
  Bell,
  PackagePlus,
  BookOpen,
  CircleHelp,
  Compass,
  FolderOpen,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Menu,
  X,
  Settings,
  ShieldCheck,
  Sparkles,
  Boxes,
  Building2,
  History,
  Users,
} from 'lucide-react';
import { lessonCreateMode } from '../lib/lesson-create-route';
import { isLessonPlaygroundRoute } from '../lib/lesson-playground-route';
import { isWorkspaceNavItemCurrent } from '../lib/workspace-nav';
import { useMenuLightDismiss } from '../lib/use-light-dismiss';
import { useSession } from '../lib/session';
import { useClientReady } from '../lib/use-client-ready';
import { useLearningProfile } from '../lib/learning-profile';
import { Avatar, initialsOf } from './ui/avatar';
import { BrandLogo } from './brand-logo';
import type { Permission } from '@lessoncloud/types';
const groups = [
  {
    title: 'Workspace',
    items: [
      { href: '/console/learn/create', label: 'Create Lesson', icon: Sparkles, cta: true },
      { href: '/console/learn', label: 'My lessons', icon: BookOpen },
      { href: '/console/learn/library', label: 'Library', icon: FolderOpen },
      { href: '/console/learn/sources', label: 'My sources', icon: GraduationCap },
      { href: '/console/learn/discover', label: 'Discover lessons', icon: Compass },
    ],
  },
  {
    title: '3DPlayground',
    items: [
      { href: '/console/learn/studio/create', label: 'Create Experience', icon: PackagePlus },
      { href: '/console/models', label: '3DExperiences', icon: Boxes },
      { href: '/console/learn/progress', label: 'My progress', icon: Activity },
    ],
  },
];
export function AgentWorkspaceShell({
  children,
  initialPath,
}: {
  children: ReactNode;
  initialPath?: string;
}) {
  const ready = useClientReady();
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef<string | null>(null);
  // The router can expose a different URL while hydrating. Use the server request
  // for both initial renders, then follow the live router on client navigation.
  const livePath = usePathname();
  const liveSearch = useSearchParams();
  const initial = initialPath ? new URL(initialPath, 'https://lessoncloud.invalid') : null;
  const pathname = initial?.pathname ?? livePath,
    searchParams = initial?.searchParams ?? liveSearch,
    { session, memberships, switchTenant, signOut, can } = useSession(),
    [open, setOpen] = useState(false),
    [error, setError] = useState('');
  const [creator, setCreator] = useState<'open' | 'closed' | null>(null);
  useEffect(() => setCreator(null), [livePath, liveSearch]);
  const profile = useLearningProfile();
  useMenuLightDismiss();
  const platform = useQuery({
    queryKey: ['platform-access'],
    enabled: !!session,
    queryFn: () =>
      apiFetch<{ granted: boolean; elevated: boolean; role: string | null }>('/platform/access'),
    staleTime: 30000,
  });
  const teacher = profile.data?.persona === 'teacher';
  const platformMode = pathname.startsWith('/console/platform');
  const learningGroups = groups.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => item.href !== '/console/learn/progress' || (!!profile.data && !teacher))
      .map((item) =>
        teacher && item.href === '/console/learn' ? { ...item, label: 'Teaching materials' } : item,
      ),
  }));
  const aside = useRef<HTMLElement>(null),
    menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () =>
      Array.from(
        aside.current?.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input,select',
        ) ?? [],
      ).filter((el) => el.getClientRects().length > 0);
    const frame = requestAnimationFrame(() => focusable()[0]?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (e.key === 'Tab') {
        const all = focusable(),
          first = all[0],
          last = all.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      (previous ?? menu.current)?.focus();
    };
  }, [open]);
  useEffect(() => {
    const screen = window.matchMedia('(max-width: 700px)');
    const closeOnDesktop = () => {
      if (!screen.matches) setOpen(false);
    };
    screen.addEventListener('change', closeOnDesktop);
    return () => screen.removeEventListener('change', closeOnDesktop);
  }, []);
  const settings = {
    href: '/console/learn/settings',
    label: 'Settings',
    permission: 'catalog:view',
  } as const;
  const assetItems: { href: string; label: string; icon: typeof Boxes; permission: Permission }[] =
    [
      {
        href: '/console/analytics',
        label: 'Analytics',
        icon: LayoutGrid,
        permission: 'audit:view',
      },
      { href: '/console/audit', label: 'Audit', icon: History, permission: 'audit:view' },
      { href: '/console/admin', label: 'Team', icon: Users, permission: 'tenant:manage-users' },
    ];
  const assetPage = !pathname.startsWith('/console/learn') && pathname !== '/console/models';
  const navGroups = assetPage
    ? platformMode
      ? [
          {
            title: 'Platform',
            items: [
              { href: '/console/platform', label: 'Overview', icon: ShieldCheck },
              ...(platform.data?.elevated && platform.data.role === 'PlatformAdmin'
                ? [
                    {
                      href: '/console/platform#platform-workspaces',
                      label: 'Workspaces',
                      icon: Building2,
                    },
                    {
                      href: '/console/platform#platform-accounts',
                      label: 'Accounts and access',
                      icon: Users,
                    },
                    {
                      href: '/console/platform#platform-audit',
                      label: 'Platform audit',
                      icon: History,
                    },
                  ]
                : []),
            ],
          },
        ]
      : [{ title: 'Asset workspace', items: assetItems.filter((i) => can(i.permission)) }]
    : learningGroups;
  const selected =
    [
      ...learningGroups.flatMap((g) => g.items),
      ...assetItems,
      settings,
      { href: '/console/models', label: '3DExperiences' },
    ].find((i) => i.href === pathname)?.label ??
    (isWorkspaceNavItemCurrent(pathname, '', '/console/learn/studio/create')
      ? 'Create Experience'
      : pathname.startsWith('/console/learn/library/')
        ? 'Library / Model'
        : pathname.includes('/notifications')
          ? 'Notifications'
          : pathname.includes('/settings')
            ? 'Settings'
            : pathname.includes('/help')
              ? 'Help'
              : pathname.includes('/assets/')
                ? 'Model details'
                : pathname.includes('/drafts/')
                  ? 'Lesson playground'
                  : pathname.includes('/lessons/')
                    ? 'Learning session'
                    : 'Workspace');
  useEffect(() => {
    const changed = previousPath.current !== null && previousPath.current !== pathname;
    previousPath.current = pathname;
    const content = main.current;
    if (!changed || !content) return;
    content.focus({ preventScroll: true });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const fade = content.animate([{ opacity: 0.65 }, { opacity: 1 }], {
      duration: 180,
      easing: 'ease-out',
    });
    return () => fade.cancel();
  }, [pathname]);
  if (
    pathname === '/console/learn/create' &&
    lessonCreateMode((key) => searchParams.get(key)) === 'wizard'
  )
    return (
      <div className="agent-workspace !m-0 !block !rounded-none !border-0 !bg-[#f4f6fa]">
        <header className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-hairline bg-white px-4 py-3 sm:px-10">
          <Link
            className="mr-auto flex items-center gap-2 text-[18px] font-extrabold tracking-tight text-ink"
            href="/console/learn"
          >
            <BrandLogo kind="mark" size={30} /> LessonCloud
          </Link>
          <nav
            aria-label="Lesson navigation"
            className="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-semibold text-ink-dim sm:order-none sm:w-auto"
          >
            <a href="/console/learn/create" aria-current="page" className="text-brand">
              New lesson
            </a>
            <Link href="/console/learn" className="hover:text-brand">
              My lessons
            </Link>
            <Link href="/console/models" className="hover:text-brand">
              3DExperiences
            </Link>
            <Link href="/console/learn/library" className="hover:text-brand">
              Library
            </Link>
          </nav>
          <Link
            href="/console/learn/settings"
            aria-label={`${initialsOf(session?.user.fullName ?? 'Learner')} account settings`}
          >
            <Avatar name={session?.user.fullName ?? 'Learner'} />
          </Link>
        </header>
        <main
          id="main"
          ref={main}
          tabIndex={-1}
          className="[--workspace-body-height:calc(100dvh-61px)]"
        >
          {children}
        </main>
      </div>
    );
  if (isLessonPlaygroundRoute(pathname))
    return (
      <div
        className="agent-workspace agent-playground-shell"
        data-input-modality="keyboard"
        onPointerDownCapture={(event) => {
          event.currentTarget.dataset.inputModality = 'pointer';
        }}
        onKeyDownCapture={(event) => {
          if (event.key === 'Tab') event.currentTarget.dataset.inputModality = 'keyboard';
        }}
      >
        <main id="main" ref={main} tabIndex={-1} aria-label="Lesson playground">
          {children}
        </main>
      </div>
    );
  return (
    <div
      className="agent-workspace"
      data-input-modality="keyboard"
      onPointerDownCapture={(event) => {
        event.currentTarget.dataset.inputModality = 'pointer';
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'Tab') event.currentTarget.dataset.inputModality = 'keyboard';
      }}
    >
      {open && (
        <button
          className="agent-nav-overlay"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        id="workspace-navigation"
        ref={aside}
        className={'agent-sidebar ' + (open ? 'is-open' : '')}
        aria-label={assetPage ? 'Admin navigation' : 'Learning navigation'}
      >
        <Link href="/console/learn" className="agent-brand" aria-label="LessonCloud home">
          <span className="agent-brand-mark">
            <BrandLogo variant="light" size={32} />
          </span>
          <span>LessonCloud</span>
        </Link>
        <button
          type="button"
          className="agent-mobile-close"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <nav aria-label="Workspace sections" className="agent-nav">
          {navGroups.map((group) => (
            <section key={group.title}>
              {group.title !== 'Workspace' && <h2>{group.title}</h2>}
              {group.items.map((item) => (
                <Link
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    setOpen(false);
                    if ('cta' in item && item.cta) {
                      event.preventDefault();
                      setCreator('open');
                    }
                  }}
                  aria-haspopup={'cta' in item && item.cta ? 'dialog' : undefined}
                  href={item.href}
                  aria-label={item.label}
                  key={item.href}
                  data-cta={'cta' in item && item.cta ? '' : undefined}
                  aria-current={
                    isWorkspaceNavItemCurrent(pathname, searchParams.toString(), item.href)
                      ? 'page'
                      : undefined
                  }
                >
                  <item.icon size={18} strokeWidth={1.5} />
                  <span>{item.label}</span>
                </Link>
              ))}
            </section>
          ))}
        </nav>
        {assetPage && (
          <nav className="agent-bottom-nav" aria-label="Quick switch">
            <section className="agent-market-link">
              <Link
                href="/console/learn"
                aria-label="Learning workspace"
                onClick={() => setOpen(false)}
              >
                <BookOpen size={18} strokeWidth={1.5} />
                <span>Learning workspace</span>
                <ArrowUpRight size={14} />
              </Link>
            </section>
          </nav>
        )}
        {platform.data?.granted && (
          <Link className="agent-platform-link" href="/console/platform">
            <ShieldCheck size={17} />
            Platform administration
          </Link>
        )}
        {(!assetPage || (!platformMode && can(settings.permission))) && (
          <nav className="agent-nav agent-settings-nav" aria-label="Account">
            <Link
              href={settings.href}
              aria-label={settings.label}
              aria-current={pathname === settings.href ? 'page' : undefined}
              onClick={() => setOpen(false)}
            >
              <Settings size={18} strokeWidth={1.5} />
              <span>{settings.label}</span>
            </Link>
            {!assetPage && (
              <Link
                href="/console/admin"
                aria-label="Admin"
                onClick={() => {
                  setOpen(false);
                  localStorage.setItem('void-workspace-mode', 'assets');
                  window.dispatchEvent(new Event('void-workspace-mode'));
                }}
              >
                <LayoutGrid size={18} strokeWidth={1.5} />
                <span>Admin</span>
              </Link>
            )}
          </nav>
        )}
        <div className="agent-account-card">
          <div className="agent-person">
            <Avatar name={session?.user.fullName ?? 'Learner'} />
            <div>
              <strong>{session?.user.fullName}</strong>
              <span>
                {!profile.data
                  ? 'Loading access…'
                  : profile.data.workspace.kind === 'organization' && can('tenant:manage-users')
                    ? 'Administrator'
                    : profile.data.persona === 'teacher'
                      ? 'Teacher'
                      : 'Learner'}
              </span>
            </div>
            <button
              aria-label="Sign out"
              title="Sign out"
              onClick={() => void signOut().catch((e) => setError(e.message))}
            >
              <LogOut size={16} />
            </button>
          </div>
          {memberships.length > 1 && (
            <label className="agent-workspace-picker">
              Workspace
              <select
                aria-label="Switch workspace"
                value={session?.tenant.id}
                onChange={(e) =>
                  void switchTenant(e.target.value).catch((e) => setError(e.message))
                }
              >
                {memberships.map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </aside>
      <div className="agent-content" inert={open || undefined}>
        <header className="agent-topbar">
          <button
            ref={menu}
            className="agent-mobile-menu"
            aria-label="Open navigation"
            aria-expanded={open}
            aria-controls="workspace-navigation"
            disabled={!ready}
            onClick={() => setOpen(true)}
          >
            <Menu size={20} />
          </button>
          <span className="agent-workspace-name">
            {assetPage ? 'Admin' : (session?.tenant.name ?? 'Learning workspace')}
          </span>
          <span aria-hidden>/</span>
          <strong>{selected}</strong>
          <div className="agent-topbar-actions">
            <Link href="/console/learn/notifications" aria-label="Notifications">
              <Bell size={18} />
            </Link>
            <Link href="/console/learn/help" aria-label="Help and support">
              <CircleHelp size={18} />
            </Link>
          </div>
        </header>
        {profile.error && (
          <p className="agent-status agent-error" role="alert">
            Your workspace role could not be confirmed.{' '}
            <button className="underline" onClick={() => void profile.refetch()}>
              Try again
            </button>
          </p>
        )}
        <main
          id="main"
          ref={main}
          tabIndex={-1}
          className={
            'agent-main' + (assetPage ? ' agent-asset-page' : '')
          }
        >
          {children}
        </main>
      </div>
      {creator && (
        <LessonDialog open={creator === 'open'} onDismiss={() => setCreator('closed')} />
      )}
    </div>
  );
}
