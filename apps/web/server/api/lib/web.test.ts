import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DocumentError } from '../../../lib/document-text';
import { isPublicAddress, pageText, publicUrl, readWebPage } from './web-page';
import { asksForWeb, needsWeb, webQuery } from './web-query';
import { onTopic, searchWeb } from './web-search';

test('only public addresses can be opened', async () => {
  for (const a of ['127.0.0.1', '10.231.121.152', '192.168.1.4', '172.20.0.1', '169.254.169.254', '100.64.1.1', '0.0.0.0', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'fc00::1', 'fe80::1', '64:ff9b::a00:1', '2002:7f00:1::'])
    assert.equal(isPublicAddress(a), false, a);
  for (const a of ['8.8.8.8', '103.102.166.224', '2606:4700::1111']) assert.equal(isPublicAddress(a), true, a);
  for (const u of ['http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'file:///etc/passwd', 'https://a:b@example.com/', 'https://example.com:8080/', 'nonsense'])
    assert.throws(() => publicUrl(u), DocumentError, u);
  // A public-looking name that points inside.
  await assert.rejects(readWebPage('http://localhost/'), /isn’t a public web page/);
});

test('a page gives its article, not its menus', () => {
  const { title, text } = pageText(`<html><head><title>x</title><meta property="og:title" content="Rain &amp; rivers"></head><body><nav>Home | Shop</nav>
    <article><h1>Rain</h1><p>Water <b>falls</b> from clouds.</p><script>bad()</script><p>${'Rivers carry it back to the sea. '.repeat(20)}</p></article><footer>Cookies</footer></body></html>`);
  assert.equal(title, 'Rain & rivers');
  assert.match(text, /^Rain\nWater falls from clouds\.\nRivers/);
  assert.doesNotMatch(text, /Shop|bad|Cookies/);
});

test('search words leave out the class and anything personal', () => {
  assert.equal(webQuery('Search the web for Chandrayaan-3 landing, class 8, 40 minutes'), 'Chandrayaan-3 landing');
  assert.equal(webQuery('What are the latest findings about water on the Moon?'), 'water on the Moon');
  assert.equal(webQuery('Who won the Nobel Prize in Physics in 2026?'), 'won the Nobel Prize in Physics in 2026');
  assert.equal(webQuery('What is the current population of India?'), 'population of India');
  assert.equal(webQuery('irrigation asha@example.com +91 98765 43210 https://x.y/z'), 'irrigation');
});

test('the web is used for questions about now, and when asked for', () => {
  for (const m of ['What is the latest CBSE syllabus change?', 'who won the Nobel Prize in Physics in 2026?', 'Search the internet for tidal power']) assert.equal(needsWeb(m), true, m);
  for (const m of ['What is photosynthesis?', 'Is five minutes enough for the quiz?', 'Make the opener shorter', 'What is an electric current?', 'Search for a heart model']) assert.equal(needsWeb(m), false, m);
  assert.equal(asksForWeb('Update it with facts from the internet'), true);
});

test('the search server adds pages, and its outage leaves Wikipedia', async () => {
  const real = globalThis.fetch;
  Object.assign(process.env, { WEB_SEARCH_URL: 'https://search.test', WEB_SEARCH_KEY: 'k' });
  let down = false;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('https://search.test/')) return Response.json({ query: { pages: [] } });
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer k');
    if (down) return Response.json({ error: { message: 'busy' } }, { status: 503 });
    const snippet = 'Tidal energy comes from the rise and fall of the sea, which turns turbines under the water twice a day.';
    return Response.json({ data: [
      { title: 'Tidal energy', url: 'https://localhost/tides', site: 'example.org', snippet },
      { title: 'Tidal energy', url: 'http://example.org/', site: 'example.org', snippet },
      { title: 'Jazz music', url: 'https://localhost/jazz', site: 'example.org', snippet: 'Music. '.repeat(20) },
    ] });
  };
  try {
    const found = await searchWeb('tidal energy');
    // The page itself is private and never opened, so the search's own lines are used.
    assert.deepEqual(found.map((s) => [s.reference.url, s.passages.length]), [['https://localhost/tides', 1]]);
    down = true;
    assert.deepEqual(await searchWeb('tidal power stations'), []);
  } finally {
    globalThis.fetch = real;
    delete process.env.WEB_SEARCH_URL;
    delete process.env.WEB_SEARCH_KEY;
  }
});

test('results about something else are left out, and an outage is not an error', async () => {
  assert.equal(onTopic('Volcanoes', 'A volcano is a rupture in the crust'), true);
  assert.equal(onTopic('methods of irrigation', 'The history of jazz music'), false);
  const real = globalThis.fetch;
  const page = { index: 1, title: 'Volcano', fullurl: 'https://en.wikipedia.org/wiki/Volcano', extract: `A volcano is a rupture in the crust. ${'Lava comes out. '.repeat(20)}` };
  let calls = 0;
  try {
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.deepEqual(await searchWeb('Volcanoes'), []);
    globalThis.fetch = async () => (calls++, Response.json({ query: { pages: [page, { ...page, index: 2, title: 'Jazz', extract: 'Music. '.repeat(50) }] } }));
    const [found, ...rest] = await searchWeb('Volcanoes');
    assert.deepEqual([found!.reference.title, found!.reference.site, rest.length], ['Volcano', 'Wikipedia', 0]);
    await searchWeb('volcanoes');
    assert.equal(calls, 2, 'the same topic is looked up once');
  } finally {
    globalThis.fetch = real;
  }
});
