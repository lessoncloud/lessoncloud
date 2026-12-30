/**
 * Looks things up on the internet for a lesson or a question.
 *
 * Wikipedia is always used: it is free, needs no key and covers every language LessonCloud teaches in.
 * With WEB_SEARCH_URL and WEB_SEARCH_KEY set, our own search server searches the open web too, which
 * is what brings in recent facts. Only the search words leave the platform, never who asked. Nothing
 * here throws: without an answer in time the work simply goes on without the web.
 */
import type { WebReference } from '@lessoncloud/types';
import { SCHOOL_WORDS, webQuery } from './web-query';
import { readWebPage, WEB_USER_AGENT } from './web-page';
import type { SourceText } from './source-excerpt';

export interface WebSource extends SourceText { readonly reference: WebReference }

/**
 * Wikipedia allows 10 requests a minute from a program that doesn't say who runs it, and 200 with a
 * web or email address. WEB_CONTACT is that address; the owner decides whether to give one.
 */
const userAgent = () => {
  const contact = process.env.WEB_CONTACT?.trim();
  return contact ? `lesson-reader/1.0 (${contact.replace(/[^\x21-\x7e]|[()]/g, '')})` : WEB_USER_AGENT;
};

/** The same topic within the hour (the outline, the lesson, a second try) is looked up once. */
const recent = new Map<string, { at: number; found: WebSource[] }>();
const KEEP_MS = 60 * 60_000;

const today = () => new Date().toISOString().slice(0, 10);
const words = (text: string) =>
  [...new Set((text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => (w.length > 3 || /[^\x00-\x7f]/.test(w)) && !SCHOOL_WORDS.has(w)))];
/** Search engines always return something. At least half of the topic's words must be there. */
export function onTopic(query: string, text: string) {
  const wanted = words(query);
  const found = text.toLowerCase();
  // "Volcanoes" is on a page about a "volcano".
  return wanted.length > 0 && wanted.filter((w) => found.includes(w.length > 5 ? w.slice(0, -2) : w)).length * 2 >= wanted.length;
}

async function json(url: string, init: RequestInit, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { ...init, signal, headers: { 'user-agent': userAgent(), ...init.headers } });
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
  return response.json();
}

type WikiPage = { index?: number; title?: string; extract?: string; fullurl?: string; pageprops?: { disambiguation?: string } };
async function wikipedia(query: string, language: string, signal: AbortSignal): Promise<WebSource[]> {
  // Words in the Latin alphabet are looked up in English, unless the lesson's language uses it too.
  const latin = /^[\x00-\u024f\s\p{P}]*$/u.test(query);
  const wiki = !/^[a-z]{2,3}$/.test(language) || (latin && !['id', 'ms'].includes(language)) ? 'en' : language;
  const api = (values: Record<string, string>) =>
    json(`https://${wiki}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', ...values })}`, {}, signal) as
      Promise<{ query?: { pages?: WikiPage[] } }>;
  // Two requests in all: Wikipedia allows few a minute. First the openings of the best matches…
  const found = await api({
    generator: 'search', gsrsearch: query, gsrlimit: '4', prop: 'info|pageprops|extracts', inprop: 'url', ppprop: 'disambiguation',
    explaintext: '1', exintro: '1', exlimit: 'max',
  });
  const pages = (found.query?.pages ?? [])
    .filter((p) => p.title && p.fullurl && p.pageprops?.disambiguation === undefined && onTopic(query, `${p.title} ${p.extract ?? ''}`))
    .sort((a, b) => (a.index ?? 9) - (b.index ?? 9))
    .slice(0, 2);
  if (!pages.length) return [];
  // …then the whole text of the best one.
  const whole = await api({ titles: pages[0]!.title!, prop: 'extracts', explaintext: '1' }).catch(() => null);
  return pages.flatMap((page, i) => {
    const text = (i === 0 && whole?.query?.pages?.[0]?.extract) || page.extract || '';
    const body = text.split(/\n==+ (?:See also|References|Notes|Further reading|External links|Bibliography) ==+/)[0]!.replace(/^=+ (.*?) =+$/gm, '$1').trim();
    if (body.length < 200) return [];
    return [{
      title: `Wikipedia: ${page.title}`,
      passages: body.slice(0, 30_000).split(/\n{2,}/),
      reference: { kind: 'web' as const, title: page.title!.slice(0, 200), url: page.fullurl!, site: 'Wikipedia', license: 'CC BY-SA 4.0', read: today() },
    }];
  });
}

/** Leaves the rest of the request enough time when a page is slow. */
const PAGE_MS = 4000;
type Result = { title?: unknown; url?: unknown; site?: unknown; snippet?: unknown };
/**
 * The open web through our own search server (`web-search-server/`, SearXNG on the Mig PC). It returns
 * links with a line or two each, so the best pages are then read here.
 */
async function openWeb(query: string, language: string, server: string, key: string, signal: AbortSignal): Promise<WebSource[]> {
  const answer = (await json(new URL('/v1/search', server).href, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, language: /^[a-z]{2,3}$/.test(language) ? language : 'en', limit: 8 }),
  }, signal)) as { data?: Result[] };
  const results = (Array.isArray(answer.data) ? answer.data : []).flatMap(({ title, url, site, snippet }) =>
    typeof title === 'string' && title.trim() && typeof url === 'string' && url.startsWith('https://') && url.length <= 1000 && URL.canParse(url)
      ? [{ title: title.trim(), url, site: String(site || new URL(url).hostname).slice(0, 100), snippet: typeof snippet === 'string' ? snippet : '' }]
      : [],
  ).filter((r) => onTopic(query, `${r.title} ${r.snippet}`)).slice(0, 4);
  const pages = await Promise.all(results.map((r) => readWebPage(r.url, PAGE_MS).catch(() => null)));
  return results.flatMap((r, i) => {
    const text = pages[i]?.passages.map((p) => p.text).join('\n\n').slice(0, 30_000) ?? '';
    // A page that can't be read still has the lines the search found.
    const passages = onTopic(query, text) ? text.split(/\n{2,}/) : r.snippet.length >= 80 ? [r.snippet] : [];
    return passages.length
      ? [{ title: `${r.site}: ${r.title}`.slice(0, 120), passages, reference: { kind: 'web' as const, title: r.title.slice(0, 200), url: r.url, site: r.site, read: today() } }]
      : [];
  }).slice(0, 3);
}

export async function searchWeb(
  topic: string,
  options: { language?: string; timeoutMs?: number } = {},
): Promise<WebSource[]> {
  const query = webQuery(topic);
  if (process.env.WEB_SEARCH === 'off' || !query) return [];
  const id = `${options.language ?? 'en'}:${query.toLowerCase()}`;
  const before = recent.get(id);
  if (before && Date.now() - before.at < KEEP_MS) return before.found;
  const signal = AbortSignal.timeout(options.timeoutMs ?? 8000);
  const server = process.env.WEB_SEARCH_URL?.trim(), key = process.env.WEB_SEARCH_KEY?.trim();
  const found = await Promise.allSettled([
    server && key ? openWeb(query, options.language ?? 'en', server, key, signal) : [],
    wikipedia(query, options.language ?? 'en', signal),
  ]);
  for (const f of found) if (f.status === 'rejected') console.warn('[web-search]', (f.reason as Error).message);
  const sources = found.flatMap((f) => (f.status === 'fulfilled' ? f.value : []));
  if (found.every((f) => f.status === 'fulfilled')) {
    if (recent.size >= 200) recent.delete(recent.keys().next().value!);
    recent.set(id, { at: Date.now(), found: sources });
  }
  return sources;
}
