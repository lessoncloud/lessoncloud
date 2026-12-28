import { notFound } from 'next/navigation';
import { emailTemplate } from '@lessoncloud/db/email-templates';
import { EmailEditor } from '@/components/email-editor';
import { PageHead } from '@/components/ui';
import { secured } from '@/server/auth';
import { mailConfigured } from '@/server/mail';
import { emailTemplateEdits } from '@/server/queries';

export const metadata = { title: 'Email' };

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const def = emailTemplate(key);
  if (!def) notFound();
  const [, data] = await secured('emails.manage', emailTemplateEdits);
  return (
    <>
      <PageHead title={def.name} back={{ href: '/emails', label: 'Emails' }} note={def.trigger} />
      <EmailEditor
        templateKey={def.key}
        edit={data.edits[def.key] ?? null}
        ready={data.ready}
        canSendTest={mailConfigured()}
        origin={process.env.PUBLIC_WEB_ORIGIN || 'https://lessoncloud.app'}
      />
    </>
  );
}
