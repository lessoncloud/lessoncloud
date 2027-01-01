import { campaignKey } from '@lessoncloud/db/campaign';

const slot = 'lc:campaign';
const day = 86400000;
function allowed() {
  return navigator.doNotTrack !== '1' && !('globalPrivacyControl' in navigator && navigator.globalPrivacyControl);
}

export async function rememberCampaign(url: URL) {
  try {
    if (!allowed()) return;
    const key = await campaignKey(url);
    if (!key) return;
    sessionStorage.setItem(slot, JSON.stringify({ key, until: Date.now() + day }));
    return key;
  } catch { return; }
}

export function campaignHeaders(path: string, method?: string): Record<string, string> {
  try {
    if (typeof window === 'undefined' || method !== 'POST') return {};
    const signup = path === '/auth/individuals' || path === '/auth/google/complete';
    if (!signup && !/^\/learning\/(agent\/threads\/[^/]+\/messages|lesson-plans(?:\/(?:from-lesson|examples)\/[^/]+)?)$/.test(path)) return {};
    const state = JSON.parse(sessionStorage.getItem(slot) ?? 'null');
    if (!state) return {};
    if (!allowed() || !(state.until > Date.now())) {
      sessionStorage.removeItem(slot);
      return {};
    }
    if (signup && /^[0-9a-f]{24}$/.test(state.key)) return { 'x-lc-campaign': state.key };
    if (!signup && typeof state.receipt === 'string' && /^[a-f0-9]{24}\.\d{13}\.[a-zA-Z0-9_-]{43}$/.test(state.receipt))
      return { 'x-lc-first': state.receipt };
  } catch { /* Storage may be blocked. */ }
  return {};
}

export function rememberReceipt(response: Response) {
  try {
    const receipt = response.headers.get('x-lc-first');
    if (receipt && allowed()) sessionStorage.setItem(slot, JSON.stringify({ receipt, until: Number(receipt.split('.')[1]) }));
  } catch { /* Never interrupt signup. */ }
}
