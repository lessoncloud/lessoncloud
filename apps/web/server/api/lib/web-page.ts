/**
 * Reads the words of one public web page or PDF.
 *
 * People choose the address, so this must never reach a private network: the address a name resolves
 * to is checked at the moment of connecting, and again after every redirect.
 */
import http from 'node:http';
import https from 'node:https';
import { lookup as resolve } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import { decodeEntities, DocumentError, readDocument, toPassages, type DocumentText } from '../../../lib/document-text';

/** Names the kind of program, not the platform or its people. */
export const WEB_USER_AGENT = 'Mozilla/5.0 (compatible; lesson-reader/1.0)';
const MAX_BYTES = 8 * 1024 * 1024;
const REDIRECTS = 4;

// Two lists: Node also holds an IPv4 address against IPv6 rules.
const PRIVATE_4 = new BlockList(), PRIVATE_6 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) PRIVATE_4.addSubnet(net, bits, 'ipv4');
// Only ordinary public addresses are left: 2000::/3 without the ranges that wrap an IPv4 address.
for (const [net, bits] of [['::', 3], ['4000::', 2], ['8000::', 1], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16]] as const)
  PRIVATE_6.addSubnet(net, bits, 'ipv6');

export const isPublicAddress = (address: string) => {
  const family = isIP(address);
  return family === 4 ? !PRIVATE_4.check(address, 'ipv4') : family === 6 ? !PRIVATE_6.check(address, 'ipv6') : false;
};

const NOT_PUBLIC = 'That address isn’t a public web page.';
const publicLookup: LookupFunction = (host, options, done) =>
  resolve(host, { ...options, all: true }, (error, found) => {
    if (error) return done(new DocumentError('That website can’t be found. Check the link.'), '', 4);
    if (!found.length || found.some((a) => !isPublicAddress(a.address))) return done(new DocumentError(NOT_PUBLIC), '', 4);
    if (options.all) return (done as unknown as (e: null, all: typeof found) => void)(null, found);
    done(null, found[0]!.address, found[0]!.family);
  });

export function publicUrl(value: string, base?: string): URL {
  if (!URL.canParse(value, base)) throw new DocumentError('That isn’t a web address.');
  const url = new URL(value, base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port)
    throw new DocumentError('Use an ordinary public link that starts with https://');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // A name goes through publicLookup; a number never does.
  if (isIP(host) && !isPublicAddress(host)) throw new DocumentError(NOT_PUBLIC);
  return url;
}

type Fetched = { url: URL; type: string; bytes: Buffer; redirect?: string };

function get(url: URL, signal: AbortSignal): Promise<Fetched> {
  return new Promise((done, fail) => {
    const request = (url.protocol === 'https:' ? https : http).get(
      url,
      {
        lookup: publicLookup,
        signal,
        headers: { 'user-agent': WEB_USER_AGENT, accept: 'text/html,application/pdf,text/plain;q=0.9,*/*;q=0.1', 'accept-encoding': 'gzip, deflate, br' },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const type = response.headers['content-type'] ?? '';
        const stop = (error: Error) => {
          response.destroy();
          fail(error);
        };
        if (status >= 300 && status < 400 && response.headers.location) {
          response.destroy();
          return done({ url, type, bytes: Buffer.alloc(0), redirect: response.headers.location });
        }
        if (status === 401 || status === 403 || status === 429)
          return stop(new DocumentError('That website doesn’t let other programs read this page. Copy the words into Write notes instead.'));
        if (status === 404 || status === 410) return stop(new DocumentError('That page doesn’t exist any more.'));
        if (status !== 200) return stop(new DocumentError('That website had a problem. Try again later.'));
        if (!/^(text\/(html|plain)|application\/(xhtml\+xml|pdf))\b/i.test(type))
          return stop(new DocumentError('That link isn’t an article or a PDF, so there are no words to read.'));
        const chunks: Buffer[] = [];
        let size = 0;
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) return stop(new DocumentError('That page is too large to read.'));
          chunks.push(chunk);
        });
        response.on('error', fail);
        response.on('end', () => {
          try {
            const raw = Buffer.concat(chunks), limit = { maxOutputLength: MAX_BYTES * 2 };
            const coding = response.headers['content-encoding'];
            done({
              url, type,
              bytes: coding === 'gzip' ? gunzipSync(raw, limit) : coding === 'br' ? brotliDecompressSync(raw, limit)
                : coding === 'deflate' ? inflateSync(raw, limit) : raw,
            });
          } catch {
            fail(new DocumentError('That page couldn’t be read.'));
          }
        });
      },
    );
    request.on('error', fail);
  });
}

/** The readable words of a page: its article when it marks one, without menus, scripts and forms. */
export function pageText(html: string): { title: string; text: string } {
  const attribute = (tag: string, name: string) =>
    tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))?.slice(1).find((v) => v !== undefined) ?? '';
  const og = html.match(/<meta\b[^>]*\bproperty\s*=\s*["']og:title["'][^>]*>/i)?.[0];
  const title = decodeEntities((og && attribute(og, 'content')) || html.match(/<title\b[^>]*>([^<]*)/i)?.[1] || '').replace(/\s+/g, ' ').trim();
  let body = html.replace(/<!--[\s\S]*?-->/g, ' ');
  for (const tag of ['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'nav', 'header', 'footer', 'aside', 'form', 'button', 'select'])
    body = body.replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}\\s*>`, 'gi'), ' ');
  const words = (part: string) =>
    decodeEntities(
      part
        .replace(/<\/?(?:p|div|section|article|main|h[1-6]|li|ul|ol|tr|table|br|blockquote|pre|figure|figcaption|dt|dd)\b[^>]*>/gi, '\n')
        .replace(/<\/t[dh]\s*>/gi, ' | ')
        .replace(/<[^>]*>/g, ''),
    ).split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  const whole = words(body.replace(/^[\s\S]*?<body\b[^>]*>/i, ''));
  for (const tag of ['article', 'main']) {
    const open = body.search(new RegExp(`<${tag}\\b`, 'i')), close = body.toLowerCase().lastIndexOf(`</${tag}`);
    const inner = open >= 0 && close > open ? words(body.slice(open, close)) : '';
    if (inner.length > 400) return { title, text: inner };
  }
  return { title, text: whole };
}

export interface WebPage extends DocumentText { url: string; title: string }

export async function readWebPage(link: string, timeoutMs = 15_000): Promise<WebPage> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = publicUrl(link);
  try {
    for (let hop = 0; hop <= REDIRECTS; hop++) {
      const page = await get(url, signal);
      if (page.redirect) {
        url = publicUrl(page.redirect, url.href);
        continue;
      }
      const name = `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`;
      if (/pdf/i.test(page.type)) {
        const file = decodeURIComponentSafe(url.pathname.split('/').pop() ?? '');
        return { url: url.href, title: (file || name).slice(0, 200), ...(await readDocument(page.bytes, 'pdf')) };
      }
      const start = page.bytes.subarray(0, 2048).toString('latin1');
      const charset = (page.type.match(/charset=["']?([\w-]+)/i) ?? start.match(/<meta[^>]*charset=["']?([\w-]+)/i))?.[1] ?? 'utf-8';
      let decoder: TextDecoder;
      try {
        decoder = new TextDecoder(charset);
      } catch {
        decoder = new TextDecoder();
      }
      const source = decoder.decode(page.bytes);
      const { title, text } = /plain/i.test(page.type) ? { title: '', text: source } : pageText(source);
      const read = toPassages([{ page: 1, text }]);
      if (text.length < 200)
        throw new DocumentError('There are almost no words on that page. It may need a sign-in, or be a video or an app.');
      return { url: url.href, title: (title || name).slice(0, 200), ...read };
    }
    throw new DocumentError('That link keeps sending readers elsewhere, so it couldn’t be opened.');
  } catch (error) {
    if (error instanceof DocumentError) throw error;
    throw new DocumentError(
      signal.aborted ? 'That website took too long to answer. Try again later.' : 'That website can’t be reached. Check the link.',
    );
  }
}

function decodeURIComponentSafe(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
