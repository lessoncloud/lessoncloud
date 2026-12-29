import { notFound } from 'next/navigation';
import { aiPrompt } from '@lessoncloud/db/ai-prompts';
import { PromptEditor } from '@/components/prompt-editor';
import { PageHead } from '@/components/ui';
import { promptHistory } from '@/server/ai';
import { secured } from '@/server/auth';

export const metadata = { title: 'AI prompt' };

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const def = aiPrompt(key);
  if (!def) notFound();
  const [, history] = await secured('prompts.manage', () => promptHistory(key));
  return (
    <>
      <PageHead title={def.name} back={{ href: '/prompts', label: 'AI prompts' }} note={def.about} />
      <PromptEditor promptKey={key} {...history} />
    </>
  );
}
