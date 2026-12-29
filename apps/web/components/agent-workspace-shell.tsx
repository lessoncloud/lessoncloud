'use client';
import { modelLabPath } from '../lib/studio-paths';
import { LessonDialog } from './lesson-dialog';
import { CreditBalance } from './credit-balance';
import Link from 'next/link';
import { studioTools } from './studio-tools';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Activity,
  Bell,
  BookOpen,
  CircleHelp,
  Compass,
  FolderOpen,
  Files,
  FilePenLine,
  UsersRound,
  Inbox,
  LayoutGrid,
  LogOut,
  X,
  Settings,
  Award,
  GraduationCap,
  ExternalLink,
  CreditCard,
  MessageSquarePlus,
  ShieldCheck,
  Sparkles,
  Building2,
  History,
  Users,
  BookText,
  ChevronRight,
  House,
  PanelLeft,
  Search,
  Send,
  Presentation,
  ArrowLeftRight,
  Gauge,
} from 'lucide-react';
import { WorkspaceSearch, type SearchPage } from './workspace-search';
import { FeedbackButton } from './feedback-button';
import { isLessonPlaygroundRoute } from '../lib/lesson-playground-route';
import { createLessonPath, isWorkspaceNavItemCurrent } from '../lib/workspace-nav';
import { useMenuLightDismiss } from '../lib/use-light-dismiss';
import { useSession } from '../lib/session';
import { useClientReady } from '../lib/use-client-ready';
import { useLearningProfile } from '../lib/learning-profile';
import { Avatar } from './ui/avatar';
import { BrandLogo } from './brand-logo';
import type { Permission } from '@lessoncloud/types';
import { recordRoute } from '../lib/return-path';
import { usePioneer } from '../lib/use-pioneer';
const groups = [
  {
    title: 'Workspace',
    items: [
      { href: '/workspace', label: 'Home', icon: House },
      { href: '/workspace/lessons', label: 'My lessons', icon: BookOpen },
      { href: '/workspace/lessons?filter=drafts', label: 'Drafts', icon: FilePenLine },
      { href: '/workspace/lessons?filter=shared', label: 'Shared with me', icon: Inbox },
      { href: '/workspace/teams', label: 'Teaching teams', icon: UsersRound },
      { href: '/workspace/progress', label: 'My progress', icon: Activity },
    ],
  },
  {
    title: 'Resources',
    items: [
      { href: '/workspace/discover', label: 'Discover lessons', icon: Compass },
      { href: '/workspace/sources', label: 'My sources', icon: Files },
      { href: '/workspace/templates', label: 'Slide templates', icon: Presentation },
    ],
  },
  {
    title: '3D Studio',
    items: [
      { href: '/workspace/library', label: 'Model library', icon: FolderOpen },
      studioTools.model,
      studioTools.scene,
      studioTools.gallery,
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
  const router = useRouter();
  const [narrow, setNarrow] = useState(false);
  // The 3D tools need the room: each opens with the narrow rail, whatever the person's own setting,
  // and gives it back on leaving. Expanding it there lasts until they open something else.
  const tool = Object.values(studioTools).find((t) =>
    pathname === t.href || pathname.startsWith(`${t.href}/`),
  )?.href;
  const [expandedIn, setExpandedIn] = useState<string | null>(null);
  useEffect(() => setExpandedIn(null), [tool]);
  const collapsed = tool ? expandedIn !== tool : narrow;
  const [tip, setTip] = useState<{
    label: string;
    group?: string;
    top: number;
    left: number;
  } | null>(null);
  // Collapsed rail: show each icon's name beside it on hover or keyboard focus.
  const showTip = (event: { target: EventTarget | null }) => {
    if (!collapsed || open) return;
    const el = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      'a[aria-label], button[aria-label]',
    );
    if (!el) return setTip(null);
    const box = el.getBoundingClientRect();
    setTip({
      label: el.getAttribute('aria-label') ?? '',
      group: el.dataset.tipGroup,
      top: box.top + box.height / 2,
      left: box.right + 10,
    });
  };
  const [creator, setCreator] = useState<'open' | 'closed' | null>(null);
  useEffect(() => setCreator(null), [livePath]);
  const [searching, setSearching] = useState(false);
  const [inviteHidden, setInviteHidden] = useState(true);
  useEffect(() => {
    setNarrow(localStorage.getItem('lc-sidebar-collapsed') === '1');
    setInviteHidden(localStorage.getItem('lc-invite-card-hidden') === '1');
  }, []);
  function toggleSidebar() {
    if (window.matchMedia('(max-width: 700px)').matches) {
      setOpen(true);
      return;
    }
    if (tool) {
      setExpandedIn(collapsed ? tool : null);
      return;
    }
    setNarrow((value) => {
      localStorage.setItem('lc-sidebar-collapsed', value ? '0' : '1');
      return !value;
    });
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearching((value) => !value);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  // Remember where each page was opened from, for the lesson player's back button.
  useEffect(() => {
    const query = liveSearch.toString();
    recordRoute(query ? `${livePath}?${query}` : livePath);
  }, [livePath, liveSearch]);
  useEffect(() => {
    // Older links open lesson creation as `/workspace/lessons?create=1`; it is its own page now.
    if (livePath !== '/workspace/lessons' || liveSearch.get('create') !== '1') return;
    const session = liveSearch.get('session');
    const lesson = liveSearch.get('lesson');
    router.replace(
      lesson
        ? `/workspace/drafts/${encodeURIComponent(lesson)}`
        : createLessonPath + (session ? `?session=${encodeURIComponent(session)}` : ''),
    );
  }, [livePath, liveSearch, router]);
  const profile = useLearningProfile();
  useMenuLightDismiss();
  const pioneer = usePioneer();
  const platform = useQuery({
    queryKey: ['platform-access'],
    enabled: !!session,
    queryFn: () =>
      apiFetch<{
        granted: boolean;
        elevated: boolean;
        role: string | null;
        consoleUrl: string | null;
      }>('/platform/access'),
    staleTime: 30000,
  });
  const unread = useQuery({
    queryKey: ['notifications', 'unread-count', session?.tenant.id, session?.user.id],
    enabled: !!session,
    staleTime: 60_000,
    refetchInterval: 120_000,
    queryFn: () =>
      apiFetch<{ unreadCount: number }>('/notifications?pageSize=1&page=1&unreadOnly=true'),
  });
  const teacher = profile?.persona === 'teacher';
  const platformMode = pathname.startsWith('/workspace/platform');
  const learningGroups = groups.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.href !== '/workspace/progress' || (!!profile && !teacher)),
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
    href: '/workspace/settings',
    label: 'Settings',
    permission: 'catalog:view',
  } as const;
  const assetItems: { href: string; label: string; icon: typeof LayoutGrid; permission: Permission }[] =
    [
      {
        href: '/workspace/analytics',
        label: 'Analytics',
        icon: LayoutGrid,
        permission: 'audit:view',
      },
      { href: '/workspace/audit', label: 'Audit', icon: History, permission: 'audit:view' },
      { href: '/workspace/admin', label: 'Team', icon: Users, permission: 'tenant:manage-users' },
    ];
  const assetPage = /^\/workspace\/(admin|analytics|audit|platform)(?:\/|$)/.test(pathname);
  const navGroups = assetPage
    ? platformMode
      ? [
          {
            title: 'Platform',
            items: [
              { href: '/workspace/platform', label: 'Overview', icon: ShieldCheck },
              ...(platform.data?.elevated && platform.data.role === 'PlatformAdmin'
                ? [
                    {
                      href: '/workspace/platform#platform-workspaces',
                      label: 'Workspaces',
                      icon: Building2,
                    },
                    {
                      href: '/workspace/platform#platform-accounts',
                      label: 'Accounts and access',
                      icon: Users,
                    },
                    {
                      href: '/workspace/platform#platform-audit',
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
    ].find((i) => i.href.startsWith('/workspace/lessons')
      ? isWorkspaceNavItemCurrent(pathname, searchParams.toString(), i.href)
      : i.href === pathname)?.label ??
    (isWorkspaceNavItemCurrent(pathname, '', modelLabPath)
      ? studioTools.model.label
      : pathname === '/workspace/pioneers/profile'
        ? 'Pioneers / Teaching profile'
        : pathname.startsWith('/workspace/pioneers')
          ? pioneer.data?.status === 'approved'
            ? 'Pioneer Circle'
            : 'Pioneers'
      : pathname.startsWith('/workspace/library/')
        ? 'Model library / Model'
        : pathname.includes('/notifications')
          ? 'Notifications'
          : pathname.includes('/settings')
            ? 'Settings'
            : pathname.includes('/docs')
              ? 'Docs'
              : pathname.includes('/help')
              ? 'Help'
              : pathname.startsWith('/workspace/lesson-builder')
                ? 'Create lesson'
              : pathname.startsWith('/workspace/institution')
                ? 'Institution'
              : pathname.startsWith('/workspace/progress')
                ? 'Progress'
              : pathname.startsWith('/workspace/join')
                ? 'Join'
              : pathname.includes('/assets/')
                ? 'Model details'
                : pathname.includes('/drafts/')
                  ? 'Lesson playground'
                  : pathname.includes('/lessons/')
                    ? 'Learning session'
                    : 'Workspace');
  // On a short screen the current page's link can be below the fold of the menu.
  useEffect(() => {
    aside.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname]);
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
  const section =
    navGroups.find((group) =>
      group.items.some((item) =>
        isWorkspaceNavItemCurrent(pathname, searchParams.toString(), item.href),
      ),
    )?.title ?? (assetPage ? (platformMode ? 'Platform' : 'Admin') : 'Workspace');
  const roleLabel = !profile
    ? 'Loading access…'
    : profile.workspace.kind === 'organization' && can('tenant:manage-users')
      ? 'Administrator'
      : profile.persona === 'teacher'
        ? 'Teacher'
        : 'Learner';
  const searchPages: SearchPage[] = [
    ...learningGroups.flatMap((group) =>
      group.items.map((item) => ({ href: item.href, label: item.label, icon: item.icon, group: group.title, keywords: 'detail' in item ? String(item.detail) : undefined })),
    ),
    { href: '/workspace?history=1', label: 'Chat history', icon: History, group: 'Workspace' },
    { href: '/workspace/notifications', label: 'Notifications', icon: Bell, group: 'Account' },
    { href: '/workspace/help', label: 'Help and support', icon: CircleHelp, group: 'Account' },
    { href: '/workspace/docs', label: 'Docs', icon: BookText, group: 'Account' },
    { href: settings.href, label: 'Settings', icon: Settings, group: 'Account' },
    ...assetItems
      .filter((item) => can(item.permission))
      .map((item) => ({ href: item.href, label: item.label, icon: item.icon, group: 'Admin' })),
  ];
  const showInvite = !assetPage && !inviteHidden && can('tenant:manage-users');
  const closeNav = () => setOpen(false);
  return (
    <div
      className={'agent-workspace agent-shell-v2' + (collapsed ? ' agent-sidebar-collapsed' : '')}
      data-input-modality="keyboard"
      onPointerDownCapture={(event) => {
        event.currentTarget.dataset.inputModality = 'pointer';
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'Tab') event.currentTarget.dataset.inputModality = 'keyboard';
      }}
    >
      {open && (
        <button className="agent-nav-overlay" aria-label="Close navigation" onClick={closeNav} />
      )}
      <aside
        id="workspace-navigation"
        ref={aside}
        className={'agent-sidebar ' + (open ? 'is-open' : '')}
        aria-label={assetPage ? 'Admin navigation' : 'Learning navigation'}
        onMouseOver={showTip}
        onFocus={showTip}
        onMouseLeave={() => setTip(null)}
        onBlur={() => setTip(null)}
        onScroll={() => setTip(null)}
      >
        <Link href="/workspace" className="agent-brand" aria-label="LessonCloud home">
          <span className="agent-brand-mark">
            <BrandLogo variant="light" size={30} />
          </span>
          <span>LessonCloud</span>
        </Link>
        <button
          type="button"
          className="agent-mobile-close"
          aria-label="Close navigation"
          onClick={closeNav}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <nav aria-label="Workspace sections" className="agent-nav">
          {navGroups.map((group, index) => (
            <section key={group.title}>
              {index > 0 && <h2>{group.title}</h2>}
              {group.items.map((item) => (
                <Link
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    closeNav();
                    if ('cta' in item && item.cta) {
                      event.preventDefault();
                      router.push(createLessonPath);
                    }
                  }}
                  href={item.href}
                  aria-label={item.label}
                  title={collapsed ? undefined : 'detail' in item ? String(item.detail) : undefined}
                  data-tip-group={index > 0 ? group.title : undefined}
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
        {showInvite && (
          <div className="agent-invite-card">
            <button
              type="button"
              className="agent-invite-close"
              aria-label="Hide this card"
              onClick={() => {
                localStorage.setItem('lc-invite-card-hidden', '1');
                setInviteHidden(true);
              }}
            >
              <X size={13} />
            </button>
            <span className="agent-invite-icon" aria-hidden>
              <Send size={16} />
            </span>
            <strong>Invite your team</strong>
            <p>Bring other teachers into this workspace to build and share lessons together.</p>
            <Link href="/workspace/admin" onClick={closeNav}>
              Invite people
            </Link>
          </div>
        )}
        <nav className="agent-nav agent-footer-nav" aria-label="Account">
          {/* LessonCloud Pioneers: the way in, then the applicant's status, then the member's number. */}
          {!assetPage && pioneer.data && (
            <Link
              href="/workspace/pioneers"
              aria-label="Pioneers"
              aria-current={pathname.startsWith('/workspace/pioneers') ? 'page' : undefined}
              onClick={closeNav}
            >
              <Compass size={18} strokeWidth={1.5} />
              <span>Pioneers</span>
              <span className="agent-pioneer-chip" data-state={pioneer.data.status}>
                {pioneer.data.status === 'approved'
                  ? `#${String(pioneer.data.number ?? 0).padStart(3, '0')}`
                  : pioneer.data.status === 'applied'
                    ? 'Applied'
                    : 'New'}
              </span>
            </Link>
          )}
          {assetPage && (
            <Link href="/workspace" aria-label="Learning workspace" onClick={closeNav}>
              <BookOpen size={18} strokeWidth={1.5} />
              <span>Learning workspace</span>
              <ArrowUpRight size={14} className="agent-footer-out" />
            </Link>
          )}
          {platform.data?.granted && (
            <Link
              href={platform.data.consoleUrl ?? '/workspace/platform'}
              // The admin portal is a separate app with its own sign-in.
              {...(platform.data.consoleUrl && { target: '_blank', rel: 'noopener' })}
              aria-label="Admin Panel"
              aria-current={pathname === '/workspace/platform' ? 'page' : undefined}
              onClick={closeNav}
            >
              <ShieldCheck size={18} strokeWidth={1.5} />
              <span>Admin Panel</span>
              {platform.data.consoleUrl && (
                <ArrowUpRight size={14} className="agent-footer-out" />
              )}
            </Link>
          )}
          {/* Admin opens only for people allowed to use at least one admin page. */}
          {!assetPage && assetItems.some((i) => can(i.permission)) && (
            <Link
              href={assetItems.find((i) => can(i.permission))!.href}
              aria-label="Admin"
              onClick={() => {
                closeNav();
                localStorage.setItem('void-workspace-mode', 'assets');
                window.dispatchEvent(new Event('void-workspace-mode'));
              }}
            >
              <LayoutGrid size={18} strokeWidth={1.5} />
              <span>Admin</span>
            </Link>
          )}
        </nav>
        {/* The account menu sits at the foot of the sidebar. Its menu opens above it, or beside
            the narrow rail, fixed to the window so the sidebar's edges never cut it off. */}
        <details
          className="agent-account-menu agent-sidebar-account"
          data-menu
          onToggle={(e) => {
            const d = e.currentTarget;
            if (!d.open) return;
            const r = d.querySelector('summary')!.getBoundingClientRect();
            const beside = collapsed && !open;
            d.style.setProperty('--acct-left', `${beside ? r.right + 10 : r.left}px`);
            d.style.setProperty(
              '--acct-bottom',
              `${beside ? window.innerHeight - r.bottom : window.innerHeight - r.top + 8}px`,
            );
          }}
        >
          <summary
            className="agent-sidebar-account-trigger"
            aria-label="Account menu"
            title={session?.user.fullName ?? 'Account'}
          >
            <Avatar src={session?.user.avatarUrl} name={session?.user.fullName ?? 'Learner'} size="sm" />
            <span className="agent-account-name">
              <strong>
                {session?.user.fullName ?? 'Your account'}
                {pioneer.data?.status === 'approved' && (
                  <img className="agent-pioneer-badge" src="/pioneers/pioneer-badge.webp" alt="Pioneer" title={`Pioneer #${pioneer.data.number}`} width={16} height={16} />
                )}
              </strong>
              <small>{profile?.workspace.name ?? roleLabel}</small>
            </span>
          </summary>
          <div
            className="agent-account-pop acct-pop"
            role="menu"
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest('a, button[role="menuitem"]'))
                target.closest('details')?.removeAttribute('open');
            }}
          >
            <div className="agent-person">
              <Avatar src={session?.user.avatarUrl} name={session?.user.fullName ?? 'Learner'} />
              <div>
                <strong>{session?.user.fullName}</strong>
                <span>{session?.user.email ?? roleLabel}</span>
              </div>
            </div>
            <Link href="/workspace/settings?section=billing" className="acct-link-card" aria-label="Plan and billing">
              <CreditBalance />
            </Link>
            <div className="acct-card acct-ws">
              <div>
                <span className="acct-kicker">Current workspace</span>
                <strong>{profile?.workspace.name ?? 'Your workspace'}</strong>
                <span className="acct-sub">
                  {roleLabel} · {profile?.workspace.kind === 'organization' ? 'Organization' : 'Personal'}
                </span>
              </div>
              {memberships.length > 1 && (
                <label className="acct-switch" title="Switch workspace">
                  <ArrowLeftRight size={15} aria-hidden />
                  <select
                    aria-label="Switch workspace"
                    value={session?.tenant.id}
                    onChange={(e) =>
                      void switchTenant(e.target.value).catch((e) => setError(e.message))
                    }
                  >
                    {memberships.map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.id === profile?.workspace.id ? profile.workspace.name : m.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <hr />
            <Link href={settings.href} role="menuitem">
              <Settings size={15} /> Settings
            </Link>
            <Link href="/workspace/settings?section=billing" role="menuitem">
              <CreditCard size={15} /> Plan and billing
            </Link>
            <Link href="/workspace/notifications" role="menuitem">
              <Bell size={15} /> Notifications
              {!!unread.data?.unreadCount && <span className="acct-count">{unread.data.unreadCount}</span>}
            </Link>
            {can('tenant:manage-users') && (
              <Link href="/workspace/admin" role="menuitem">
                <Users size={15} /> Manage workspace
              </Link>
            )}
            {can('audit:view') && (
              <Link href="/workspace/analytics" role="menuitem">
                <Gauge size={15} /> Usage analytics
              </Link>
            )}
            <hr />
            <Link href="/workspace/pioneers" role="menuitem">
              <Award size={15} /> {pioneer.data?.status === 'approved' ? 'Pioneer Circle' : 'Become a Pioneer'}
            </Link>
            <a href="https://academy.lessoncloud.app" target="_blank" rel="noopener noreferrer" role="menuitem">
              <GraduationCap size={15} /> Academy
              <ExternalLink size={12} className="acct-ext" aria-hidden />
            </a>
            <hr />
            <Link href="/workspace/help" role="menuitem">
              <CircleHelp size={15} /> Help and support
            </Link>
            <Link href="/workspace/docs" role="menuitem">
              <BookText size={15} /> Docs and resources
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => window.dispatchEvent(new Event('lc:open-feedback'))}
            >
              <MessageSquarePlus size={15} /> Send feedback
            </button>
            <hr />
            <button
              type="button"
              role="menuitem"
              onClick={() => void signOut().catch((e) => setError(e.message))}
            >
              <LogOut size={15} /> Sign out
            </button>
            {error && <p role="alert">{error}</p>}
            <p className="acct-legal">
              <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link> ·{' '}
              <Link href="/brand">Brand</Link>
            </p>
          </div>
        </details>
      </aside>
      {tip && collapsed && !open && (
        <div className="agent-rail-tip" role="tooltip" style={{ top: tip.top, left: tip.left }}>
          <strong>{tip.label}</strong>
          {tip.group && <span>{tip.group}</span>}
        </div>
      )}
      <div className="agent-content" inert={open || undefined}>
        <header className="agent-topbar">
          <button
            ref={menu}
            type="button"
            className="agent-sidebar-toggle"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={open || !collapsed}
            aria-controls="workspace-navigation"
            disabled={!ready}
            onClick={toggleSidebar}
          >
            <PanelLeft size={18} strokeWidth={1.6} />
          </button>
          <nav className="agent-breadcrumb" aria-label="Breadcrumb">
            <span>{section}</span>
            <ChevronRight size={14} aria-hidden />
            <strong aria-current="page">{selected}</strong>
          </nav>
          <button
            type="button"
            className="agent-search-trigger"
            onClick={() => setSearching(true)}
            aria-haspopup="dialog"
          >
            <Search size={15} aria-hidden />
            <span>Search everything…</span>
            <kbd>⌘</kbd>
            <kbd>K</kbd>
          </button>
          <div className="agent-topbar-actions">
            <button
              type="button"
              className="agent-icon-btn agent-search-icon"
              aria-label="Search everything"
              onClick={() => setSearching(true)}
            >
              <Search size={17} />
            </button>
            {!assetPage && (
              <details data-menu className="agent-create">
                <summary className="agent-chip-btn agent-chip-primary" aria-label="Create">
                  <Sparkles size={15} />
                  <span>Create</span>
                </summary>
                <div className="agent-create-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={(e) => {
                      (e.currentTarget.closest('details') as HTMLDetailsElement).open = false;
                      setCreator('open');
                    }}
                  >
                    <BookOpen size={18} />
                    <span>
                      <strong>Lesson</strong>
                      <small>Plan a class with slides, 3D and a quiz</small>
                    </span>
                  </button>
                  <Link role="menuitem" href={studioTools.scene.href}>
                    <studioTools.scene.icon size={18} />
                    <span>
                      <strong>Simulation</strong>
                      <small>{studioTools.scene.detail}</small>
                    </span>
                  </Link>
                  <Link role="menuitem" href={studioTools.model.href}>
                    <studioTools.model.icon size={18} />
                    <span>
                      <strong>3D model</strong>
                      <small>{studioTools.model.detail}</small>
                    </span>
                  </Link>
                </div>
              </details>
            )}
            <Link
              href="/workspace?history=1"
              className="agent-icon-btn"
              aria-label="Chat history"
              title="Chat history"
            >
              <History size={17} />
            </Link>
            <Link
              href="/workspace/notifications"
              className="agent-icon-btn"
              aria-label={
                unread.data?.unreadCount
                  ? `Notifications, ${unread.data.unreadCount} unread`
                  : 'Notifications'
              }
              title="Notifications"
            >
              <Bell size={17} />
              {!!unread.data?.unreadCount && <span className="agent-unread-dot" aria-hidden />}
            </Link>
            <FeedbackButton />
            <Link href="/workspace/docs" className="agent-icon-btn" aria-label="Docs" title="Docs">
              <BookText size={17} />
            </Link>
            <Link href="/workspace/help" className="agent-icon-btn" aria-label="Help and support" title="Help">
              <CircleHelp size={17} />
            </Link>
          </div>
        </header>
        <main
          id="main"
          ref={main}
          tabIndex={-1}
          className={'agent-main' + (assetPage ? ' agent-asset-page' : '')}
        >
          {children}
        </main>
      </div>
      {creator && <LessonDialog open={creator === 'open'} onDismiss={() => setCreator('closed')} />}
      <WorkspaceSearch open={searching} pages={searchPages} onClose={() => setSearching(false)} />
    </div>
  );
}
