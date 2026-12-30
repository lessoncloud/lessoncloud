import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DocumentError } from '../../../lib/document-text';
import { isPublicAddress, pageText, publicUrl, readWebPage } from './web-page';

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
