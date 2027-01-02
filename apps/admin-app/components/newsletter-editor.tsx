'use client';
import { useState, type FormEvent } from 'react';
import { LIMITS, type NewsletterContent } from '@lessoncloud/db/newsletter-email';
import { saveIssue } from '@/server/newsletter-actions';
import { FormField, useActions } from './actions';
import { Problem } from './problem';

export function NewsletterEditor({ id, revision, content, lessons }: { id: string; revision: number; content: NewsletterContent; lessons: { id: string; title: string }[] }) {
  const { perform } = useActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const text = (name: string) => String(f.get(name) ?? '');
    setBusy(true);
    setError('');
    const result = await perform(() =>
      saveIssue({
        id, revision, subject: text('subject'), intro: text('intro'), lessonId: text('lessonId'), lessonText: text('lessonText'),
        ideas: content.ideas.map((_, n) => ({ title: text(`title${n}`), text: text(`text${n}`), prompt: text(`prompt${n}`) })),
        tipTitle: text('tipTitle'), tip: text('tip'), news: text('news'),
      }),
    );
    setBusy(false);
    if (!result.ok) setError(result.error);
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4">
      <FormField field={{ name: 'subject', label: 'Subject', value: content.subject, maxLength: LIMITS.subject }} />
      <FormField field={{ name: 'intro', label: 'Opening', type: 'textarea', value: content.intro, maxLength: LIMITS.intro }} />
      <FormField field={{ name: 'lessonId', label: 'Lesson to open', type: 'select', optional: true, value: content.lessonId ?? '', options: [{ value: '', label: 'No lesson this week' }, ...lessons.map((l) => ({ value: l.id, label: l.title }))] }} />
      <FormField field={{ name: 'lessonText', label: 'Why open it', type: 'textarea', optional: true, value: content.lessonText, maxLength: LIMITS.lessonText }} />
      {content.ideas.map((idea, n) => (
        <fieldset key={n} className="grid gap-3 rounded-control border border-line p-4">
          <legend className="px-1 font-semibold">Idea {n + 1}</legend>
          <FormField field={{ name: `title${n}`, label: 'Title', value: idea.title, maxLength: LIMITS.ideaTitle }} />
          <FormField field={{ name: `text${n}`, label: 'Text', type: 'textarea', optional: true, value: idea.text, maxLength: LIMITS.ideaText }} />
          <FormField field={{ name: `prompt${n}`, label: 'What its button asks Leo for', value: idea.prompt, maxLength: LIMITS.ideaPrompt }} />
        </fieldset>
      ))}
      <FormField field={{ name: 'tipTitle', label: 'Teaching tip', value: content.tipTitle, maxLength: LIMITS.tipTitle }} />
      <FormField field={{ name: 'tip', label: 'Tip text', type: 'textarea', value: content.tip, maxLength: LIMITS.tip }} />
      <FormField field={{ name: 'news', label: 'New on LessonCloud', type: 'textarea', optional: true, value: content.news, maxLength: LIMITS.news, hint: 'One item per line. Only you write this: Leo never reports news. Leave it empty to skip this part.' }} />
      {error && <Problem>{error}</Problem>}
      <button className="btn btn-primary justify-self-start" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
    </form>
  );
}
