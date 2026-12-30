/** What the internet says, as a prompt: for writing a lesson, or for answering a question. */
import { prompt, type PromptText } from '@lessoncloud/db/ai-prompt-store';
import type { WebReference } from '@lessoncloud/types';
import { sourceExcerpt } from './source-excerpt';
import { needsWeb } from './web-query';
import { searchWeb, type WebSource } from './web-search';

const day = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** The parts of the pages that matter to `about`. Empty text when there are none. */
export async function webPrompt(key: 'web.lesson' | 'web.answer', pages: readonly WebSource[], about: string, limit: number): Promise<PromptText> {
  const passages = sourceExcerpt(pages, about, limit);
  return passages ? prompt(key, { date: day(), passages }) : { text: '', id: '' };
}

export interface WebAnswer { readonly prompt: PromptText; readonly pages: readonly WebReference[] }

/** Looks up a question about something recent. Null when the message doesn't need it or nothing fits. */
export async function lookUp(message: string, topic = ''): Promise<WebAnswer | null> {
  if (!needsWeb(message)) return null;
  const pages = await searchWeb(`${message} ${topic}`.trim(), { timeoutMs: 6000 });
  return pages.length
    ? { prompt: await webPrompt('web.answer', pages, `${message} ${topic}`, 3000), pages: pages.map((p) => p.reference) }
    : null;
}
/** Links to show under a reply. */
export const webLinks = (web: WebAnswer | null) =>
  (web?.pages ?? []).slice(0, 4).map((p) => ({ label: `${p.site}: ${p.title}`.slice(0, 80), href: p.url }));
