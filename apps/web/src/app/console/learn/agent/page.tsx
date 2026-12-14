import { PersonalLearningAgent } from '../../../../components/personal-learning-agent';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const has = (key: string) => query[key] !== undefined;
  const lessonIntent =
    query.intent === 'lesson' || ['model', 'asset', 'plan', 'sources'].some(has);
  return <PersonalLearningAgent initialLessonIntent={lessonIntent} />;
}

export const metadata = { title: 'Learning assistant — Void Space' };
