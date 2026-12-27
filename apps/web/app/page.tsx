import { LearningLanding } from '../components/learning-landing';

// Signed-in visitors never reach this page: middleware.ts sends them to /workspace (Home).
export const metadata = {
  title: 'LessonCloud — 3D in Every Classroom',
  description:
    'Create interactive 3D lessons for schools, colleges and universities in 13 languages. Bring your own materials, shape the AI draft and let students explore models from every angle.',
};
export default function Page() {
  return <LearningLanding />;
}
