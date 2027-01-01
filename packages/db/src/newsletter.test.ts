import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextMonday, timeToWrite } from './newsletter';
import { linkTarget, newsletterWarnings, readNewsletter, renderNewsletter, type NewsletterFacts } from './newsletter-email';
import { encodeHeader, mimeMessage } from './newsletter-mail';

const facts: NewsletterFacts = { lesson: { id: '11111111-1111-4111-8111-111111111111', title: 'Volcanoes <b>', summary: 'See 3 layers of a volcano.', audience: 'Class 8' } };
const answer = {
  subject: 'Why volcanoes erupt', intro: 'A short week.', lesson: 'Open it to see 3 layers.', picture: 'A volcano cut open.',
  ideas: ['Moon', 'Heart', 'Trade'].map((t) => ({ title: t, text: 'Why?', prompt: `${t} & more, Class 6` })), tip: { title: 'Wait', text: 'Count to five.' },
};

test('issues go out on Monday at 8:00 am in India and are written from Thursday', () => {
  assert.equal(nextMonday(new Date('2027-01-01T04:00:00Z')).toISOString(), '2027-01-04T02:30:00.000Z');
  assert.equal(nextMonday(new Date('2027-01-04T02:29:00Z')).toISOString(), '2027-01-04T02:30:00.000Z');
  assert.equal(nextMonday(new Date('2027-01-03T11:30:00Z')).toISOString(), '2027-01-04T02:30:00.000Z');
  assert.equal(nextMonday(new Date('2027-01-31T22:00:00Z')).toISOString(), '2027-02-01T02:30:00.000Z');
  // The scheduled run on Monday must not start the next issue.
  assert.equal(nextMonday(new Date('2027-01-04T02:30:00Z')).toISOString(), '2027-01-11T02:30:00.000Z');
  assert.equal(timeToWrite(new Date('2027-01-04T02:45:00Z')), false);
  assert.equal(timeToWrite(new Date('2027-01-06T02:30:00Z')), false);
  assert.equal(timeToWrite(new Date('2027-01-07T02:30:00Z')), true);
});

test('an incomplete answer is refused, and news from Leo is never kept', () => {
  const content = readNewsletter(`\`\`\`json\n${JSON.stringify({ ...answer, news: 'We launched a shop' })}\n\`\`\``, facts);
  assert.equal(content.news, '');
  assert.equal(content.lessonId, facts.lesson!.id);
  assert.throws(() => readNewsletter(JSON.stringify({ ...answer, ideas: answer.ideas.slice(1) }), facts));
  assert.throws(() => readNewsletter('Sorry', facts));
  assert.equal(readNewsletter(JSON.stringify(answer), { lesson: null }).lessonText, '');
});

test('numbers and claims that were not given to Leo are pointed out', () => {
  const content = readNewsletter(JSON.stringify(answer), facts);
  assert.deepEqual(newsletterWarnings(content, facts), []);
  const found = newsletterWarnings({ ...content, intro: '5,000 teachers use our new feature.' }, facts);
  assert.match(found[0]!, /5,000/);
  assert.match(found[1]!, /new feature/);
});

test('the email is safe, and its links stay on our own site', () => {
  const content = { ...readNewsletter(JSON.stringify(answer), facts), news: '- One\n\n- <script>' };
  const links = { origin: 'https://lessoncloud.app', issueId: 'i', banner: null, manage: 'https://lessoncloud.app/workspace/settings?section=notifications' };
  const mail = renderNewsletter(content, facts.lesson, { name: 'Asha Rao' }, links);
  assert.match(mail.html, /Hi Asha,/);
  assert.match(mail.html, /Volcanoes &lt;b&gt;/);
  assert.ok(!mail.html.includes('<script>'));
  assert.match(mail.text, /workspace\/settings\?section=notifications/);
  // A lesson that isn't public any more is left out.
  assert.ok(!renderNewsletter(content, null, { name: null }, links).html.includes('A lesson to open'));
  assert.equal(linkTarget('idea1', content), '/workspace/create?prompt=Moon%20%26%20more%2C%20Class%206');
  assert.equal(linkTarget('https://evil.example', content), '/workspace');
});

test('the message carries a long subject whole and refuses extra headers', () => {
  const subject = 'ज्वालामुखी क्यों फटते हैं और हम उनसे क्या सीखते हैं';
  const decoded = encodeHeader(subject).split('\r\n ').map((w) => {
    assert.ok(w.length <= 75);
    return Buffer.from(w.slice(10, -2), 'base64').toString();
  }).join('');
  assert.equal(decoded, subject);
  const mime = mimeMessage({ to: 'a@b.c\r\nBcc: x@y.z', subject: 'Hi', html: '<p>', text: 't', manageUrl: 'https://x.y' }, 'from@b.c');
  assert.ok(!/\r\nBcc:/.test(mime));
});

test('UTC defaults and draft changes use the correct Indian calendar day', async () => {
  const { inIndia, mondaySlot, utcPattern } = await import('./newsletter-time');
  const sunday = new Date('2027-01-03T11:30:00Z');
  const at = mondaySlot(sunday, '02:30');
  assert.equal(inIndia(at), 'Mon, 4 Jan 2027, 8:00 AM IST');
  assert.equal(inIndia(mondaySlot(at, '18:29'), false), 'Monday, 11:59 PM IST');
  assert.equal(inIndia(mondaySlot(at, '18:30')), 'Tue, 5 Jan 2027, 12:00 AM IST');
  assert.equal(nextMonday(at, '02:31').toISOString(), '2027-01-04T02:31:00.000Z');
  assert.equal(nextMonday(at, '00:00').toISOString(), '2027-01-11T00:00:00.000Z');
  for (const value of ['24:00', '10:60', '7:00', '', '02:30:00']) assert.equal(utcPattern.test(value), false);
});

test('the weekly layout retains tracked actions, the optional banner and account unsubscribe', () => {
  const content = readNewsletter(JSON.stringify(answer), facts);
  const links = { origin: 'https://lessoncloud.app', issueId: 'demo', banner: 'https://lessoncloud.app/banner?x=1&y=2', manage: 'https://lessoncloud.app/workspace/settings?section=notifications' };
  const mail = renderNewsletter(content, facts.lesson, { name: 'Priya' }, links);
  for (const action of ['lesson','idea1','idea2','idea3','start']) {
    const url = links.origin + '/api/v1/newsletter/go/demo/' + action;
    assert.ok(mail.html.includes('href="' + url + '"'));
    assert.ok(mail.text.includes(url));
  }
  assert.ok(mail.html.includes('banner?x=1&amp;y=2'));
  assert.ok(mail.html.includes('href="' + links.manage + '"'));
});
