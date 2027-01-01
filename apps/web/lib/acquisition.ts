const publicPages = new Map<string, string>([
  ['/', 'home'], ['/pricing', 'pricing'], ['/pioneers', 'pioneers'], ['/contact', 'contact'],
]);
export const dimensions = {
  page: ['home','pricing','pioneers','contact'],
  source: ['direct_or_unknown','search','social','referral','internal'],
  channel: ['qr','email','social','paid_social','cpc','organic','referral','other','untagged'],
  browser: ['edge','firefox','chrome','safari','other'],
  device: ['tablet','mobile','desktop_or_other'],
} as const;

function referral(referrer: string, origin: string) {
  if (!referrer) return 'direct_or_unknown';
  const url = new URL(referrer);
  if (url.origin === origin || /(^|\.)lessoncloud\.app$/.test(url.hostname)) return 'internal';
  if (/(^|\.)(google\.(com|co\.in|in|co\.uk)|bing\.com|duckduckgo\.com|search\.yahoo\.com)$/.test(url.hostname)) return 'search';
  if (/(^|\.)(facebook\.com|instagram\.com|linkedin\.com|youtube\.com|x\.com|t\.co|whatsapp\.com)$/.test(url.hostname)) return 'social';
  return 'referral';
}

export function landing(url: URL, referrer: string, ua: string) {
  const page = publicPages.get(url.pathname);
  if (!page || /bot|spider|crawl|headless|preview/i.test(ua)) return;
  const medium = url.searchParams.get('utm_medium')?.trim().toLowerCase();
  const channel = medium ? dimensions.channel.find(v => v === medium && v !== 'untagged') ?? 'other' : 'untagged';
  const browser = /Edg(A|iOS)?\//.test(ua) ? 'edge' : /Firefox|FxiOS/.test(ua) ? 'firefox'
    : /Chrome|CriOS/.test(ua) ? 'chrome' : /Safari/.test(ua) ? 'safari' : 'other';
  const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? 'tablet' : /Mobile|iPhone/i.test(ua) ? 'mobile' : 'desktop_or_other';
  return { page, source: referral(referrer, url.origin), channel, browser, device };
}
