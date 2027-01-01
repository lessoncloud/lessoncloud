'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Activity, BookOpen, Building2, ChartColumn, CheckCheck, Coins, Compass, CreditCard, ExternalLink, FileLock2, Flag, Gauge, GraduationCap, History, LogOut, Mail, Megaphone, Newspaper, Menu, MessageSquare, Power, ScrollText, Search, Server, ShieldCheck, UserCheck, UserCog, Users, Workflow, X, type LucideIcon } from 'lucide-react';
import { can, ROLE_LABEL, type Permission, type PlatformRole } from '@/lib/permissions';
import { endSession, keepAlive } from '@/server/auth-actions';
import { search, type SearchResults } from '@/server/actions';
import { Modal } from './actions';

interface Item { href: string; label: string; icon: LucideIcon; permission: Permission }
const NAV: { title: string; items: Item[] }[] = [
  {
    title: 'Platform',
    items: [
      { href: '/', label: 'Overview', icon: Gauge, permission: 'overview.read' },
      { href: '/analytics', label: 'Analytics', icon: ChartColumn, permission: 'analytics.read' },
      { href: '/workspaces', label: 'Workspaces', icon: Building2, permission: 'workspaces.read' },
      { href: '/accounts', label: 'Accounts', icon: Users, permission: 'accounts.read' },
      { href: '/plans', label: 'Plans', icon: CreditCard, permission: 'plans.manage' },
    ],
  },
  {
    title: 'Content and support',
    items: [
      { href: '/reports', label: 'Reports', icon: Flag, permission: 'content.read' },
      { href: '/lessons', label: 'Public content', icon: BookOpen, permission: 'content.read' },
      { href: '/contact', label: 'Contact inbox', icon: Mail, permission: 'feedback.read' },
      { href: '/feedback', label: 'Feedback', icon: MessageSquare, permission: 'feedback.read' },
      { href: '/privacy', label: 'Privacy requests', icon: FileLock2, permission: 'privacy.manage' },
      { href: '/consents', label: 'Student consent', icon: UserCheck, permission: 'privacy.manage' },
      { href: '/pioneers', label: 'Pioneers', icon: Compass, permission: 'pioneers.read' },
      { href: '/academy', label: 'Academy', icon: GraduationCap, permission: 'academy.manage' },
      { href: '/announcements', label: 'Announcements', icon: Megaphone, permission: 'announcements.manage' },
      { href: '/newsletters', label: 'Newsletters', icon: Newspaper, permission: 'newsletters.manage' },
      { href: '/emails', label: 'Emails', icon: Mail, permission: 'emails.manage' },
    ],
  },
  {
    title: 'AI',
    items: [
      { href: '/ai-costs', label: 'AI costs', icon: Coins, permission: 'ai.read' },
      { href: '/ai', label: 'How Leo works', icon: Workflow, permission: 'ai.read' },
      { href: '/prompts', label: 'AI prompts', icon: ScrollText, permission: 'prompts.manage' },
      { href: '/jobs', label: 'AI jobs', icon: Activity, permission: 'jobs.read' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { href: '/service', label: 'Service controls', icon: Power, permission: 'service.manage' },
      { href: '/system', label: 'System', icon: Server, permission: 'system.read' },
      { href: '/approvals', label: 'Approvals', icon: CheckCheck, permission: 'approvals.decide' },
      { href: '/audit', label: 'Audit log', icon: History, permission: 'audit.read' },
      { href: '/team', label: 'Admin team', icon: ShieldCheck, permission: 'team.manage' },
    ],
  },
];

export function Shell({ name, role, liveData, webOrigin, children }: { name: string; role: PlatformRole; liveData: boolean; webOrigin: string; children: ReactNode }) {
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const [finding, setFinding] = useState(false);
  useEffect(() => setMenu(false), [pathname]);
  // The menu is longer than a small screen, so the current page is brought into view in it.
  useEffect(() => {
    document.querySelector('#menu [aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname, menu]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setFinding(true);
      }
      if (event.key === 'Escape') setMenu(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const link = (item: { href: string; label: string; icon: LucideIcon }) => {
    const current = pathname === item.href || (item.href !== '/' && pathname.startsWith(`${item.href}/`));
    return (
      <Link
        key={item.href}
        href={item.href}
        // Every page is a live database read, so nothing is loaded before it is asked for.
        prefetch={false}
        aria-current={current ? 'page' : undefined}
        className={clsx('flex min-h-9 items-center gap-3 rounded-control px-3 font-semibold', current ? 'bg-night-raised text-white' : 'text-[#c3c7d6] hover:bg-night-raised hover:text-white')}
      >
        <item.icon size={18} aria-hidden /> {item.label}
      </Link>
    );
  };
  return (
    <div>
      <a href="#main" className="btn btn-primary sr-only z-50 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      {menu && <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 bg-night/50 lg:hidden" onClick={() => setMenu(false)} />}
      <aside
        id="menu"
        className={clsx('on-night fixed inset-y-0 left-0 z-40 w-[15.5rem] flex-col overflow-y-auto bg-night p-3 text-white lg:flex', menu ? 'flex' : 'hidden')}
      >
        <div className="mb-4 flex items-center gap-2.5 px-2 pt-2">
          <img src="/logo/lessoncloud-mark-dark.svg" alt="" width={30} height={30} />
          <span className="text-base font-bold">LessonCloud Admin</span>
        </div>
        <p className={clsx('mb-4 rounded-control px-3 py-2 text-xs font-semibold', liveData ? 'bg-[#4a2520] text-[#ffc9c1]' : 'bg-night-raised text-[#c3c7d6]')}>
          {liveData ? 'Live data. Changes affect real people.' : 'Test data'}
        </p>
        <nav aria-label="Main" className="grid gap-5">
          {NAV.map((group) => {
            const items = group.items.filter((item) => can(role, item.permission));
            return items.length ? (
              <div key={group.title} className="grid gap-0.5">
                <p className="px-3 pb-1 text-xs text-[#9aa0b5]">{group.title}</p>
                {items.map(link)}
              </div>
            ) : null;
          })}
        </nav>
        <div className="mt-auto grid gap-0.5 border-t border-night-raised pt-3">
          <a href={webOrigin} target="_blank" rel="noreferrer" className="flex min-h-9 items-center gap-3 rounded-control px-3 font-semibold text-[#c3c7d6] hover:bg-night-raised hover:text-white">
            <ExternalLink size={18} aria-hidden /> Open LessonCloud
          </a>
          {link({ href: '/account', label: 'My access', icon: UserCog })}
          <form action={endSession}>
            <button className="flex min-h-9 w-full items-center gap-3 rounded-control px-3 font-semibold text-[#c3c7d6] hover:bg-night-raised hover:text-white">
              <LogOut size={18} aria-hidden /> Sign out
            </button>
          </form>
          <p className="truncate px-3 pt-2 text-xs text-[#9aa0b5]">{name} · {ROLE_LABEL[role]}</p>
        </div>
      </aside>
      <div className="lg:pl-[15.5rem]">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-surface px-4 py-2 lg:px-8">
          <button type="button" className="btn btn-quiet px-2 lg:hidden" aria-expanded={menu} aria-controls="menu" aria-label={menu ? 'Close menu' : 'Open menu'} onClick={() => setMenu(!menu)}>
            {menu ? <X size={20} /> : <Menu size={20} />}
          </button>
          <button type="button" onClick={() => setFinding(true)} className="flex min-h-9 w-full max-w-md items-center gap-2 rounded-control border border-line bg-ground px-3 text-ink-dim hover:border-line-strong">
            <Search size={16} aria-hidden /> <span className="truncate">{can(role, 'accounts.read') ? 'Find a person or workspace' : 'Find a workspace or lesson'}</span>
            <kbd className="ml-auto hidden text-xs sm:block">Ctrl K</kbd>
          </button>
        </div>
        <main id="main" className={clsx('mx-auto px-4 py-7 lg:px-8', pathname === '/ai' ? 'max-w-[100rem]' : 'max-w-6xl')}>{children}</main>
      </div>
      <Finder open={finding} onClose={() => setFinding(false)} />
      <IdleLock />
    </div>
  );
}

function Finder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(0);
  useEffect(() => {
    const turn = ++latest.current;
    setError('');
    if (!open || term.trim().length < 2) return setResults(null);
    const timer = setTimeout(async () => {
      const result = await search({ term }).catch(() => ({ ok: false as const, error: 'Search didn’t answer. Try again.' }));
      if (turn !== latest.current) return;
      if (result.ok) setResults(result.data ?? null);
      else setError(result.error);
    }, 300);
    return () => clearTimeout(timer);
  }, [term, open]);
  const groups = results
    ? [
        { title: 'People', items: results.people.map((r) => ({ ...r, href: `/accounts/${r.id}` })) },
        { title: 'Workspaces', items: results.workspaces.map((r) => ({ ...r, href: `/workspaces/${r.id}` })) },
        { title: 'Public lessons', items: results.lessons.map((r) => ({ ...r, href: `/lessons?q=${encodeURIComponent(r.name)}` })) },
      ].filter((group) => group.items.length)
    : [];
  const go = (href: string) => {
    onClose();
    setTerm('');
    router.push(href);
  };
  return (
    <Modal open={open} onClose={onClose} title="Find">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const first = groups[0]?.items[0];
          if (first) go(first.href);
        }}
      >
        <input className="field" type="search" aria-label="Name, email or ID" placeholder="Name, email or ID" value={term} onChange={(event) => setTerm(event.target.value)} autoFocus maxLength={120} />
      </form>
      <div aria-live="polite" className="mt-4 grid max-h-[50vh] gap-4 overflow-y-auto">
        {error && <p className="font-semibold text-bad">{error}</p>}
        {!error && term.trim().length >= 2 && !results && <p className="text-ink-dim">Searching…</p>}
        {results && !groups.length && <p className="text-ink-dim">Nothing matches “{term.trim()}”.</p>}
        {groups.map((group) => (
          <div key={group.title}>
            <p className="mb-1 text-xs text-ink-dim">{group.title}</p>
            {group.items.map((item) => (
              <button key={item.id} type="button" onClick={() => go(item.href)} className="block w-full rounded-control px-3 py-2 text-left hover:bg-ground">
                <span className="block truncate font-semibold">{item.name}</span>
                <span className="block truncate text-xs text-ink-dim">{item.detail}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </Modal>
  );
}

const MINUTE = 60_000;
/** The server ends a session after 30 idle minutes. This warns first, and clears the screen after. */
function IdleLock() {
  const pathname = usePathname();
  const active = useRef(Date.now());
  const contact = useRef(Date.now());
  const [warning, setWarning] = useState(false);
  useEffect(() => {
    contact.current = Date.now();
  }, [pathname]);
  useEffect(() => {
    const touch = () => {
      active.current = Date.now();
    };
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    const timer = setInterval(async () => {
      const idle = Date.now() - active.current;
      if (idle >= 30 * MINUTE) return window.location.assign('/sign-in?reason=idle');
      setWarning(idle >= 28 * MINUTE);
      if (idle < 5 * MINUTE && Date.now() - contact.current > 8 * MINUTE) {
        contact.current = Date.now();
        if (!(await keepAlive().catch(() => true))) window.location.assign('/sign-in?reason=ended');
      }
    }, 15_000);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      clearInterval(timer);
    };
  }, []);
  const stay = () => {
    active.current = Date.now();
    contact.current = Date.now();
    setWarning(false);
    void keepAlive().then((alive) => alive || window.location.assign('/sign-in?reason=ended'), () => undefined);
  };
  return (
    <Modal open={warning} onClose={stay} title="Still there?">
      <p className="mb-4 text-ink-dim">You’ll be signed out in under two minutes because nothing has happened here for a while.</p>
      <button type="button" className="btn btn-primary" onClick={stay}>Stay signed in</button>
    </Modal>
  );
}
