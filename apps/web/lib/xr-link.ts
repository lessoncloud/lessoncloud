/**
 * Links that start AR or VR. A browser only starts either after a tap on the page, so the link opens
 * a full-screen start page (components/xr/xr-start.tsx) where one tap is enough.
 */
export type XRWant = 'ar' | 'vr';

/** `view` is which 3D view on the page to start, counted from the top; most pages have one. */
export function xrLink(href: string, want: XRWant, view = 0) {
  const url = new URL(href);
  url.searchParams.set('xr', want);
  if (view > 0) url.searchParams.set('xrview', String(view));
  else url.searchParams.delete('xrview');
  return url.href;
}

export function readXRLink(search: string): { want: XRWant; view: number } | null {
  const params = new URLSearchParams(search);
  const want = params.get('xr');
  if (want !== 'ar' && want !== 'vr') return null;
  const view = Number(params.get('xrview'));
  return { want, view: Number.isInteger(view) && view > 0 ? view : 0 };
}

/** The address without the request, so a reload shows the ordinary page. */
export function withoutXR(href: string) {
  const url = new URL(href);
  url.searchParams.delete('xr');
  url.searchParams.delete('xrview');
  return url.href;
}

/** What to start: what the code asked for, or what this device can do instead. */
export function startableXR(want: XRWant, support: { vr: boolean; ar: boolean; quickLook: boolean; cardboard: boolean }): XRWant | null {
  const can = { ar: support.ar || support.quickLook, vr: support.vr || support.cardboard };
  const other = want === 'ar' ? 'vr' : 'ar';
  return can[want] ? want : can[other] ? other : null;
}
