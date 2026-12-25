import { LearningLanding } from '../components/learning-landing';

// Signed-in visitors never reach this page: middleware.ts sends them to /workspace (Home).
export const metadata = {
  title: 'LessonCloud — 3D lessons for every classroom',
  description:
    'Turn any topic into a lesson your class can explore in 3D. Plan it with AI, label every part, teach in 13 languages and present it live.',
};
export default function Page() {
  return <LearningLanding />;
}
