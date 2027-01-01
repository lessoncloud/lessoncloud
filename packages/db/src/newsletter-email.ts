/**
 * What a weekly newsletter contains and how it looks as an email. Pure: no database or network, so the
 * admin portal can check and preview an issue with the same code that sends it.
 */
import { BRAND, DIM, FONT, INK, LINE, copyStyle, emailButton, emailLayout, escapeHtml, eyebrow, numberMark, table, titleStyle } from './email-layout';
import { firstNameOf } from './email-templates';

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
  /** The headline stands alone when there is no banner. */
  banner: string | null;
  /** Settings > Notifications, signed in. */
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

const H3 = `margin:0 0 7px;font:700 19px/1.35 ${FONT};letter-spacing:-.35px;color:${INK}`;
const P = 'margin:0 0 10px';

export function renderNewsletter(
  content: NewsletterContent,
  lesson: NewsletterLesson | null,
  person: { name: string | null },
  links: NewsletterLinks,
): { subject: string; html: string; text: string } {
  const { origin } = links;
  const go = (key: LinkKey) => `${origin}/api/v1/newsletter/go/${links.issueId}/${key}`;
  const e = escapeHtml;
  const link = (key: LinkKey, label: string) =>
    `<a href="${e(go(key))}" style="font:700 15px/23px ${FONT};color:${BRAND};text-decoration:underline">${e(label)}</a>`;
  const news = content.news.split('\n').map((l) => l.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean);
  const hello = `Hi ${firstNameOf(person.name)},`;
  const shown = lesson && lesson.id === content.lessonId ? lesson : null;
  const section = (title: string, body: string, color = '#ffffff') =>
    `<tr><td class="pad" bgcolor="${color}" style="padding:28px 36px;border-top:1px solid ${LINE};${copyStyle}">
      <h2 style="${eyebrow};margin-bottom:14px">${e(title)}</h2>${body}</td></tr>`;
  const ideas = content.ideas.map((idea, n) =>
    `<tr>
      <td class="idea-index" width="48" valign="top" style="padding-top:${n ? 22 : 0}px">${numberMark(n+1)}</td>
      <td valign="top" style="${copyStyle};${n ? 'padding:22px 0 0;border-top:1px solid ' + LINE : ''}">
        <h3 style="${H3}">${e(idea.title)}</h3>
        ${idea.text ? `<p style="${P}">${e(idea.text)}</p>` : ''}
        ${link(`idea${n+1}` as LinkKey, 'Plan this lesson')}
        ${n < content.ideas.length - 1 ? '<div style="height:20px;line-height:20px">&nbsp;</div>' : ''}
      </td>
    </tr>`).join('');

  const html = emailLayout({
    origin, subject: content.subject, preheader: content.intro, manage: links.manage,
    rows: `<tr><td class="pad" bgcolor="#17255a" style="padding:30px 36px 34px">
      <p style="${eyebrow};color:#ffc581">${NEWSLETTER_NAME}</p>
      <h1 class="headline" style="${titleStyle};color:white;overflow-wrap:anywhere">${e(content.subject)}</h1>
    </td></tr>
    ${links.banner ? `<tr><td><img src="${e(links.banner)}" width="600" alt="" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ''}
    <tr><td class="pad" style="padding:28px 36px;${copyStyle}"><p style="${P}">${e(hello)}</p><p style="margin:0">${e(content.intro)}</p></td></tr>
    ${shown ? section('A lesson to open', `
      <h3 style="${H3};font-size:24px">${e(shown.title)}</h3>
      <p style="margin:0 0 12px;font-size:14px;color:${DIM}">${e(shown.audience)}</p>
      ${content.lessonText ? `<p style="margin:0 0 18px">${e(content.lessonText)}</p>` : ''}
      ${emailButton('Open the lesson', go('lesson'))}`, '#eef3ff') : ''}
    ${section('Three ideas for your classes', `<table ${table} width="100%" style="table-layout:fixed">${ideas}</table>`)}
    ${section('One thing to try in class', `<h3 style="${H3}">${e(content.tipTitle)}</h3><p style="margin:0">${e(content.tip)}</p>`, '#fff5e3')}
    ${news.length ? section('New on LessonCloud', `<ul style="margin:0;padding-left:20px">${news.map(item => `<li style="margin:0 0 6px">${e(item)}</li>`).join('')}</ul>`) : ''}
    <tr><td class="pad" style="padding:26px 36px 32px;border-top:1px solid ${LINE}">${emailButton('Plan your week', go('start'))}</td></tr>`,
  });

  const text = [
    content.subject, '', hello, '', content.intro, '',
    ...(shown ? ['A LESSON TO OPEN', shown.title, shown.audience, content.lessonText, go('lesson'), ''] : []),
    'THREE IDEAS FOR YOUR CLASSES',
    ...content.ideas.flatMap((i, n) => [`${n + 1}. ${i.title}`, i.text, go(`idea${n + 1}` as LinkKey), '']),
    'ONE THING TO TRY IN CLASS', content.tipTitle, content.tip, '',
    ...(news.length ? ['NEW ON LESSONCLOUD', ...news.map((n) => `- ${n}`), ''] : []),
    `Plan your week: ${go('start')}`, '', '—',
    'You get this each week because you asked for it.', `Unsubscribe in your account: ${links.manage}`,
    'LessonCloud · support@lessoncloud.app',
  ].join('\n');
  return { subject: content.subject, html, text };
}
