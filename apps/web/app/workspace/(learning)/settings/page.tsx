import { Suspense } from 'react';
import { LearningSettings } from '../../../../components/learning-settings';
export default function Page() {
  // The settings page reads ?sketchfab= after the Sketchfab sign-in returns here.
  return (
    <Suspense>
      <LearningSettings />
    </Suspense>
  );
}

export const metadata = { title: 'Settings — LessonCloud' };
