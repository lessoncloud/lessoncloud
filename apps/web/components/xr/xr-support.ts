'use client';
/**
 * What this device can do, so the viewer offers only buttons that will work:
 *
 * - `vr`: WebXR immersive VR (Quest, Pico, Vision Pro, Android Chrome with Cardboard).
 * - `ar`: WebXR immersive AR with ground tracking (Android Chrome with ARCore, Quest passthrough).
 * - `quickLook`: Apple's built-in AR viewer (iPhone, iPad, Vision Pro) for a USDZ export.
 * - `cardboard`: a phone without WebXR VR, so we draw split-screen stereo moved by the motion sensor.
 * - `handoff`: a laptop or desktop: offer a QR code to open the same view on a phone or headset.
 */
export type XRSupport = { vr: boolean; ar: boolean; quickLook: boolean; cardboard: boolean; handoff: boolean };

export const NO_SUPPORT: XRSupport = { vr: false, ar: false, quickLook: false, cardboard: false, handoff: false };

export function isMobile() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  // iPadOS reports a Mac user agent; touch points give it away.
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export async function detectXRSupport(): Promise<XRSupport> {
  if (typeof window === 'undefined') return NO_SUPPORT;
  const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
  const check = async (mode: XRSessionMode) => {
    try {
      return !!(await xr?.isSessionSupported(mode));
    } catch {
      return false;
    }
  };
  const [vr, ar] = await Promise.all([check('immersive-vr'), check('immersive-ar')]);
  const quickLook = document.createElement('a').relList.supports('ar');
  const mobile = isMobile();
  return {
    vr,
    ar,
    quickLook: !ar && quickLook,
    cardboard: !vr && mobile && typeof DeviceOrientationEvent !== 'undefined',
    handoff: !vr && !ar && !quickLook && !mobile,
  };
}
