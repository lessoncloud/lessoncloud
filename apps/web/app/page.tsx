import { LearningLanding } from '../components/learning-landing';
import { isNewYear } from '../lib/new-year';

// Drawn again every hour, so the New Year wish leaves on time without a release.
export const revalidate = 3600;

// Signed-in visitors never reach this page: middleware.ts sends them to /workspace (Home).
export default function Page() {
  return <LearningLanding newYear={isNewYear(Date.now())} />;
}
