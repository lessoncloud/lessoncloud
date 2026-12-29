import { LearningLanding } from '../components/learning-landing';

// Signed-in visitors never reach this page: middleware.ts sends them to /workspace (Home).
export default function Page() {
  return <LearningLanding />;
}
