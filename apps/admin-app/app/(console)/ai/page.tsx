import clsx from 'clsx';
import Link from 'next/link';
import { HarnessExamples, PromptVersions } from '@/components/harness-board';
import { HarnessRequests } from '@/components/harness-requests';
import { PageHead } from '@/components/ui';
import { currentSession, secured } from '@/server/auth';
import { aiRequests, promptsInUse } from '@/server/ai';
import { param, type Search } from '@/server/queries';

export const metadata = { title: 'How Leo works' };

const TABS = [
  ['', 'Everyone’s requests'],
  ['mine', 'My requests'],
  ['examples', 'Examples'],
] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const show = param(search, 'show');
  const [, [prompts, requests]] = await secured('ai.read', () =>
    Promise.all([
      promptsInUse(),
      show === 'examples'
        ? null
        : aiRequests(show === 'mine', async () => (await currentSession())?.userId ?? ''),
    ]),
  );
  const versions = Object.fromEntries(Object.entries(prompts.inUse).map(([key, p]) => [key, p.version]));
  return (
    <>
      <PageHead
        title="How Leo works"
        note="Every AI request of the last 24 hours: the way it went, where its time was spent, which textbook pages and which prompt versions it used. What people wrote and the titles of their lessons are never shown."
      />
      <nav aria-label="What to show" className="mb-5 inline-flex rounded-control border border-line bg-surface p-1">
        {TABS.map(([value, label]) => (
          <Link
            key={value}
            href={value ? `/ai?show=${value}` : '/ai'}
            prefetch={false}
            aria-current={show === value ? 'page' : undefined}
            className={clsx('rounded-md px-3 py-1.5 text-sm font-semibold', show === value ? 'bg-brand text-white' : 'text-ink-dim hover:text-ink')}
          >
            {label}
          </Link>
        ))}
      </nav>
      <PromptVersions value={versions}>
        {requests ? <HarnessRequests key={show} {...requests} /> : <HarnessExamples />}
      </PromptVersions>
    </>
  );
}
