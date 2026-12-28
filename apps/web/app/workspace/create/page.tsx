import { LessonWizard } from '@/components/lesson-wizard';

export const metadata = { title: 'Create a lesson — LessonCloud' };

/** The full-screen lesson workspace: `?prompt=` starts one, `?session=` continues a saved one. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { prompt } = await searchParams;
  return <LessonWizard initialPrompt={typeof prompt === 'string' ? prompt.slice(0, 2000) : undefined} />;
}
