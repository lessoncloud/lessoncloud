import { redirect } from 'next/navigation';

/** Lessons are listed under Teaching materials; an old or typed link to /drafts lands there. */
export default function DraftsIndex() {
  redirect('/console/learn');
}
