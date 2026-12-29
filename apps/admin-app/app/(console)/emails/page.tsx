import Link from 'next/link';
import { ChevronRight, Mail } from 'lucide-react';
import { EMAIL_GROUPS, EMAIL_TEMPLATES, emailEnabled } from '@lessoncloud/db/email-templates';
import { Badge, Notice, PageHead } from '@/components/ui';
import { ago } from '@/lib/format';
import { secured } from '@/server/auth';
import { emailTemplateEdits } from '@/server/queries';

export const metadata = { title: 'Emails' };

export default async function Page() {
  const [, data] = await secured('emails.manage', emailTemplateEdits);
  return (
    <>
      <PageHead
        title="Emails"
        note="Every email LessonCloud sends. Open one to see it as people receive it, change its wording, or switch it off."
      />
      {!data.ready && (
        <div className="mb-5">
          <Notice>Run database migration 11 to save changes. Until then every email uses its default wording.</Notice>
        </div>
      )}
      <div className="grid gap-6">
        {EMAIL_GROUPS.map((group) => (
          <section key={group}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-dim">{group}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
              {EMAIL_TEMPLATES.filter((t) => t.group === group).map((t) => {
                const edit = data.edits[t.key];
                const on = emailEnabled(t, edit);
                return (
                  <li key={t.key}>
                    <Link href={`/emails/${t.key}`} className="flex items-center gap-4 p-4 hover:bg-ground">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand">
                        <Mail size={17} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-semibold">
                          {t.name}
                          {t.required ? (
                            <Badge>Always sent</Badge>
                          ) : on ? (
                            <Badge tone="good">On</Badge>
                          ) : (
                            <Badge tone="warn">Off</Badge>
                          )}
                          {edit ? <Badge tone="brand">Edited</Badge> : null}
                        </span>
                        <span className="mt-0.5 block text-sm text-ink-dim">{t.trigger}</span>
                        {edit?.updatedAt && (
                          <span className="mt-0.5 block text-xs text-ink-faint">
                            Changed {ago(edit.updatedAt)}{edit.by ? ` by ${edit.by}` : ''}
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
