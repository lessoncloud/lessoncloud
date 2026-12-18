import { redirect } from 'next/navigation';
export default function Page() {
  redirect('/console/learn/create');
}

export const metadata = { title: 'Learning workspace — LessonCloud' };
