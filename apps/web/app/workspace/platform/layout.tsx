import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Platform administration — LessonCloud' };

export default function PageLayout({ children }: { children: ReactNode }) {
  // The admin portal (apps/admin-app) replaces this page wherever it is deployed.
  if (process.env.ADMIN_APP_ORIGIN) redirect(process.env.ADMIN_APP_ORIGIN);
  return children;
}
