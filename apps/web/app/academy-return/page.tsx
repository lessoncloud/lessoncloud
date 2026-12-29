import { redirect } from 'next/navigation';

export default function AcademyReturn() {
  const academy = process.env.NEXT_PUBLIC_ACADEMY_ORIGIN ||
    (process.env.NODE_ENV === 'production' ? 'https://academy.lessoncloud.app' : 'http://localhost:3100');
  redirect(new URL('/workshops', academy).href);
}
