/**
 * What a weekly newsletter contains and how it looks as an email. Pure: no database or network, so the
 * admin portal can check and preview an issue with the same code that sends it.
 */
import { ASSETS, BRAND, DIM, FONT, INK, LINE, escapeHtml, firstNameOf } from './email-templates';

export const NEWSLETTER_NAME = 'Plan Your Week';

export interface NewsletterLesson {
  id: string;
  title: string;
  summary: string;
  audience: string;
}
/** What Leo was given. Anything else in an issue about LessonCloud came from an administrator. */
export interface NewsletterFacts {
  lesson: NewsletterLesson | null;
}
export interface NewsletterIdea {
  title: string;
  text: string;
  /** Opens the lesson planner with these words. */
  prompt: string;
}
export interface NewsletterContent {
  subject: string;
  intro: string;
  lessonId: string | null;
  lessonText: string;
  ideas: NewsletterIdea[];
  tipTitle: string;
  tip: string;
  /** Written by an administrator only: Leo must not report news. One item per line. */
  news: string;
  /** What the banner shows. */
  picture: string;
}

export const LIMITS = { subject: 80, intro: 400, lessonText: 300, ideaTitle: 80, ideaText: 220, ideaPrompt: 200, tipTitle: 80, tip: 600, news: 800, picture: 500 } as const;
export const IDEAS = 3;

/** Asked after someone has unsubscribed, never before. */
export const LEAVING_REASONS = {
  too_many: 'I get too many emails',
  not_useful: 'It wasn’t useful for what I teach',
  not_expected: 'I didn’t expect to get it',
  not_teaching: 'I’m not teaching at the moment',
  other: 'Something else',
} as const;
export type LeavingReason = keyof typeof LEAVING_REASONS;

const clean = (value: unknown, max: number) => {
  const text = typeof value === 'string' ? value.replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim() : '';
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '));
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
};

/** Reads Leo's answer. Throws when a part is missing, so an incomplete issue is never saved. */
export function readNewsletter(text: string, facts: NewsletterFacts): NewsletterContent {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Leo’s answer could not be read.');
  const a = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  const tip = (a.tip ?? {}) as Record<string, unknown>;
  const ideas = (Array.isArray(a.ideas) ? (a.ideas as Record<string, unknown>[]) : [])
    .map((i) => ({ title: clean(i?.title, LIMITS.ideaTitle), text: clean(i?.text, LIMITS.ideaText), prompt: clean(i?.prompt, LIMITS.ideaPrompt) }))
    .filter((i) => i.title && i.prompt)
    .slice(0, IDEAS);
  const content: NewsletterContent = {
    subject: clean(a.subject, LIMITS.subject),
    intro: clean(a.intro, LIMITS.intro),
    lessonId: facts.lesson?.id ?? null,
    lessonText: facts.lesson ? clean(a.lesson, LIMITS.lessonText) : '',
    ideas,
    tipTitle: clean(tip.title, LIMITS.tipTitle),
    tip: clean(tip.text, LIMITS.tip),
    news: '',
    picture: clean(a.picture, LIMITS.picture),
  };
  if (!content.subject || !content.intro || !content.tip || ideas.length < IDEAS) throw new Error('Leo’s answer was incomplete.');
  return content;
}

/** Things an administrator should look at before approving. Simple rules; they don't replace reading it. */
export function newsletterWarnings(content: NewsletterContent, facts: NewsletterFacts): string[] {
  const out: string[] = [];
  const known = facts.lesson && facts.lesson.id === content.lessonId ? `${facts.lesson.title} ${facts.lesson.summary} ${facts.lesson.audience}` : '';
  const numbers = new Set((`${content.intro} ${content.lessonText}`.match(/\d[\d.,]*\d|\d/g) ?? []).filter((n) => !known.includes(n)));
  if (numbers.size) out.push(`Check these numbers; they aren’t in what Leo was given: ${[...numbers].join(', ')}.`);
  const written = `${content.subject} ${content.intro} ${content.lessonText} ${content.tip}`;
  const claim = written.match(/\b(new feature|launch(?:ed|ing)?|coming soon|discounts?|free credits|we(?:’|')ve added|study shows|studies show|research shows)\b/i);
  if (claim) out.push(`“${claim[0]}” sounds like news or a claim that Leo can’t know. Check it or remove it.`);
  if (content.lessonId && facts.lesson?.id !== content.lessonId) out.push('You chose another lesson. Make sure the sentence about it fits.');
  return out;
}

export interface NewsletterLinks {
  /** The web app, e.g. https://lessoncloud.app. */
  origin: string;
  issueId: string;
  /** Null shows a coloured line instead of a picture. */
  banner: string | null;
  /** The signed-in Notifications page. */
  manage: string;
}

export type LinkKey = 'lesson' | 'idea1' | 'idea2' | 'idea3' | 'start';
/** Where a link of an issue leads. Fixed places on our own site, so the counter can't redirect anywhere else. */
export function linkTarget(key: string, content: NewsletterContent): string {
  if (key === 'lesson' && content.lessonId) return `/learn/lessons/${content.lessonId}`;
  const idea = /^idea([1-3])$/.exec(key);
  const prompt = idea && content.ideas[Number(idea[1]) - 1]?.prompt;
  return prompt ? `/workspace/create?prompt=${encodeURIComponent(prompt)}` : '/workspace';
}

const H2 = `margin:0 0 6px;font-size:12px;line-height:1.4;font-weight:700;letter-spacing:.04em;color:${BRAND}`;
const H3 = `margin:0 0 6px;font-size:17px;line-height:1.35;font-weight:700;color:${INK}`;
const P = 'margin:0 0 10px;font-size:15px;line-height:1.6';

export function renderNewsletter(
  content: NewsletterContent,
  lesson: NewsletterLesson | null,
  person: { name: string | null },
  links: NewsletterLinks,
): { subject: string; html: string; text: string } {
  const { origin } = links;
  const go = (key: LinkKey) => `${origin}/api/v1/newsletter/go/${links.issueId}/${key}`;
  const e = escapeHtml;
  const link = (key: LinkKey, label: string) => `<a href="${go(key)}" style="font-size:15px;font-weight:600;color:${BRAND};text-decoration:underline">${e(label)}</a>`;
  const section = (title: string, body: string) => `<tr><td style="padding:22px 32px;border-top:1px solid ${LINE}"><h2 style="${H2}">${e(title)}</h2>${body}</td></tr>`;
  const news = content.news.split('\n').map((l) => l.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean);
  const hello = `Hi ${firstNameOf(person.name)},`;
  const shown = lesson && lesson.id === content.lessonId ? lesson : null;

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${e(content.subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f7;font-family:${FONT};color:${INK}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${e(content.intro)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f7"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="padding:0 4px 18px"><a href="${origin}" style="text-decoration:none;color:${INK}"><img src="${ASSETS}/logo/icon-192.png" width="32" height="32" alt="" style="vertical-align:middle;border-radius:8px;border:0"> <span style="vertical-align:middle;font-size:18px;font-weight:700;letter-spacing:-0.02em;color:${INK}">LessonCloud</span></a></td></tr>
<tr><td style="background:#ffffff;border:1px solid ${LINE};border-radius:16px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td>${links.banner ? `<img src="${e(links.banner)}" width="600" height="338" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0;background:#211e52">` : `<div style="height:6px;background:${BRAND}"></div>`}</td></tr>
<tr><td style="padding:28px 32px 22px"><p style="margin:0 0 6px;font-size:14px;font-weight:600;color:${DIM}">${NEWSLETTER_NAME}</p>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:${INK}">${e(content.subject)}</h1>
<p style="${P}">${e(hello)}</p><p style="${P}">${e(content.intro)}</p></td></tr>
${shown ? section('A lesson to open', `<h3 style="${H3}">${e(shown.title)}</h3><p style="margin:0 0 8px;font-size:13px;color:${DIM}">${e(shown.audience)}</p>${content.lessonText ? `<p style="${P}">${e(content.lessonText)}</p>` : ''}${link('lesson', 'Open the lesson')}`) : ''}
${section('Three ideas for your classes', content.ideas.map((i, n) => `<div style="margin:${n ? 18 : 0}px 0 0"><h3 style="${H3}">${e(i.title)}</h3>${i.text ? `<p style="${P}">${e(i.text)}</p>` : ''}${link(`idea${n + 1}` as LinkKey, 'Plan this lesson')}</div>`).join(''))}
${section('One thing to try in class', `<h3 style="${H3}">${e(content.tipTitle)}</h3><p style="${P}">${e(content.tip)}</p>`)}
${news.length ? section('New on LessonCloud', `<ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.6">${news.map((n) => `<li style="margin:0 0 6px">${e(n)}</li>`).join('')}</ul>`) : ''}
<tr><td style="padding:4px 32px 32px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:10px;background:${BRAND}"><a href="${go('start')}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px">Plan your week</a></td></tr></table></td></tr>
</table></td></tr>
<tr><td style="padding:20px 8px 0;font-size:12px;line-height:1.7;color:${DIM};text-align:center">
You get this on Sundays because you asked for it. <a href="${e(links.manage)}" style="color:${DIM}">Unsubscribe in your account</a><br>
LessonCloud · Developed by MotionWave Studios<br>
<a href="mailto:support@lessoncloud.app" style="color:${DIM}">support@lessoncloud.app</a> · <a href="${origin}/privacy" style="color:${DIM}">Privacy</a>
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    content.subject, '', hello, '', content.intro, '',
    ...(shown ? ['A LESSON TO OPEN', shown.title, shown.audience, content.lessonText, go('lesson'), ''] : []),
    'THREE IDEAS FOR YOUR CLASSES',
    ...content.ideas.flatMap((i, n) => [`${n + 1}. ${i.title}`, i.text, go(`idea${n + 1}` as LinkKey), '']),
    'ONE THING TO TRY IN CLASS', content.tipTitle, content.tip, '',
    ...(news.length ? ['NEW ON LESSONCLOUD', ...news.map((n) => `- ${n}`), ''] : []),
    `Plan your week: ${go('start')}`, '', '—',
    'You get this on Sundays because you asked for it.', `Unsubscribe in your account: ${links.manage}`,
    'LessonCloud · support@lessoncloud.app',
  ].join('\n');
  return { subject: content.subject, html, text };
}
