import dynamic from 'next/dynamic';
import { PersonalLearningAgent } from '../../../../components/personal-learning-agent';

const LessonEditor = dynamic(
  () => import('../../../../components/lesson-editor').then((module) => module.LessonEditor),
  { loading: () => <p role="status">Opening lesson editor…</p> },
);

/**
 * The single place to create: the harness decides whether a message is a question, a plan or
 * work to carry out. `?manual=1` is only the recovery path offered when the AI service fails.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  if (query.manual === '1') return <LessonEditor />;
  return <PersonalLearningAgent />;
}

export const metadata = { title: 'Create lesson — LessonCloud' };
