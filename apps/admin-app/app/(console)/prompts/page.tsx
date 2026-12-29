import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { AI_PROMPTS, PROMPT_GROUPS } from '@lessoncloud/db/ai-prompts';
import { Badge, Notice, PageHead } from '@/components/ui';
import { ago } from '@/lib/format';
import { promptsInUse } from '@/server/ai';
import { secured } from '@/server/auth';

export const metadata = { title: 'AI prompts' };

export default async function Page() {
  const [, { ready, inUse }] = await secured('prompts.manage', promptsInUse);
  return (
    <>
      <PageHead
        title="AI prompts"
        note="The instructions behind every AI step, and the version in use now. Open one to read it, compare versions, save a new one or go back to an earlier one."
      />
      {!ready && (
        <div className="mb-5">
          <Notice>Run database migration 13 to save and switch versions. Until then every step uses its built-in prompt, shown here.</Notice>
        </div>
      )}
      <div className="grid gap-6">
        {PROMPT_GROUPS.map((group) => (
          <section key={group}>
            <h2 className="mb-2 text-base font-semibold">{group}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
              {AI_PROMPTS.filter((p) => p.group === group).map((p) => {
                const now = inUse[p.key]!;
                return (
                  <li key={p.key}>
                    <Link href={`/prompts/${p.key}`} prefetch={false} className="flex items-center gap-4 px-4 py-3 hover:bg-ground">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-semibold">
                          {p.name}
                          <Badge tone={now.chosen ? 'brand' : 'plain'}>v{now.version}</Badge>
                        </span>
                        <span className="mt-0.5 block text-ink-dim">{p.about}</span>
                        {now.chosen && (
                          <span className="mt-0.5 block text-xs text-ink-faint">
                            Chosen {ago(now.at).toLowerCase()}{now.by ? ` by ${now.by}` : ''}. Built in: v{p.version}
                          </span>
                        )}
                      </span>
                      <ChevronRight size={18} className="shrink-0 text-ink-faint" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
