'use client';
/**
 * The page a VR or AR QR code opens: the whole screen is one button. Browsers refuse to start VR, AR
 * or the motion sensor without a tap, so one tap is the fewest possible.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { readXRLink, startableXR, withoutXR, type XRWant } from '../../lib/xr-link';
import { ARCubeIcon, VRHeadsetIcon } from './xr-icons';
import type { XRKit } from './xr-kit';
import { hasContent } from './xr-content';
import s from './xr.module.css';

/** What the address asks for, or null. */
export const wantedXR = () => (typeof window === 'undefined' ? null : readXRLink(window.location.search));

const SELECTOR = '[data-xr-view]';
/** Which 3D view on the page this is, counted from the top. */
export const viewIndex = (el: Element | null) => Math.max(0, el ? [...document.querySelectorAll(SELECTOR)].indexOf(el) : 0);

/** Only one view on a page may answer the link. */
let owner: object | null = null;

const WORDS = {
  ar: { title: 'See it in your room', button: 'Start AR', text: 'Point at the floor or a table, then tap to place it.' },
  quickLook: { title: 'See it in your room', button: 'Start AR', text: 'It opens in Apple’s AR viewer.' },
  vr: { title: 'Step inside', button: 'Start VR', text: 'Put the headset on, then start.' },
  cardboard: { title: 'Step inside', button: 'Start VR', text: 'Tap, then put the phone sideways into the viewer.' },
} as const;

export function XRStartScreen({
  how,
  ready,
  starting,
  note,
  onStart,
  onSkip,
}: {
  how: keyof typeof WORDS;
  ready: boolean;
  starting?: boolean;
  /** Something the person should know first: it failed, or this device can only do the other one. */
  note?: string;
  onStart: () => void;
  onSkip: () => void;
}) {
  const words = WORDS[how];
  const Icon = how === 'ar' || how === 'quickLook' ? ARCubeIcon : VRHeadsetIcon;
  return createPortal(
    <dialog
      className={s.start}
      aria-label={words.title}
      ref={(d) => {
        if (!d || d.open) return;
        d.showModal();
        // Otherwise the browser picks "View in 3D instead" while Start is still loading.
        d.focus();
      }}
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault();
        onSkip();
      }}
      // The whole screen starts it; the button is there for keyboards, controllers and screen readers.
      onClick={() => ready && !starting && onStart()}
    >
      <span className={s.startIcon}>
        <Icon size={54} aria-hidden />
      </span>
      <h2>{words.title}</h2>
      <p>{words.text}</p>
      {note && (
        <p className={s.startNote} role="alert">
          {note}
        </p>
      )}
      <button type="button" className={s.startButton} disabled={!ready || starting}>
        {!ready ? 'Loading the model…' : starting ? 'Starting…' : words.button}
      </button>
      <button
        type="button"
        className={s.startSkip}
        onClick={(e) => {
          e.stopPropagation();
          onSkip();
        }}
      >
        View in 3D instead
      </button>
    </dialog>,
    document.body,
  );
}

const forget = () => window.history.replaceState(window.history.state, '', withoutXR(window.location.href));

/** Marks a 3D view and, when the address asks for AR or VR, shows the start page for it. */
export function XRStart({ kit, mark }: { kit: XRKit; mark: RefObject<HTMLSpanElement | null> }) {
  const [want, setWant] = useState<XRWant | null>(null);
  const [ready, setReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef(kit);
  latest.current = kit;
  const me = useRef({}).current;
  const mode = want && startableXR(want, kit.support);

  // Claim the link. A page can draw fewer views on a phone, so after a while any view may answer.
  useEffect(() => {
    if (!kit.checked || !wantedXR()) return;
    const since = Date.now();
    const look = () => {
      const asked = wantedXR();
      if (!asked || (owner && owner !== me)) return;
      if (viewIndex(mark.current) !== asked.view && Date.now() - since < 6000) return;
      owner = me;
      setWant(asked.want);
      clearInterval(timer);
    };
    const timer = setInterval(look, 250);
    look();
    return () => {
      clearInterval(timer);
      if (owner === me) owner = null;
    };
  }, [kit.checked, me, mark]);

  // Ready once the model is drawn, and on an iPhone once its AR file is made, so the tap opens it at once.
  useEffect(() => {
    if (!want || !mode) return;
    let alive = true,
      last = 0;
    const timer = setInterval(() => {
      const size = hasContent(latest.current.exportRoot.current);
      if (!size || size !== last) {
        last = size;
        return;
      }
      clearInterval(timer);
      const made = mode === 'ar' ? latest.current.prepareAR() : Promise.resolve();
      void made.catch(() => undefined).then(() => alive && setReady(true));
    }, 300);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [want, mode]);

  if (!want || !mode || kit.mode !== 'none') return null;
  const how = mode === 'ar' ? (kit.support.ar ? 'ar' : 'quickLook') : kit.support.vr ? 'vr' : 'cardboard';
  const done = () => {
    forget();
    owner = null;
    setWant(null);
  };
  return (
    <XRStartScreen
      how={how}
      ready={ready}
      starting={starting}
      note={
        failed
          ? how === 'cardboard'
            ? 'It didn’t start. Allow motion access when the phone asks, then tap again.'
            : 'It didn’t start. Allow the camera or immersive view when asked, then tap again.'
          : mode !== want
            ? want === 'ar'
              ? 'This device doesn’t support AR here, but VR works.'
              : 'This device doesn’t support VR here, but AR works.'
            : undefined
      }
      onStart={() => {
        setStarting(true);
        setFailed(false);
        // Called inside the tap: nothing may be awaited before the browser is asked.
        void (mode === 'ar' ? kit.enterAR() : kit.enterVR())
          .catch(() => false)
          .then((ok) => {
            setStarting(false);
            if (ok) done();
            else setFailed(true);
          });
      }}
      onSkip={done}
    />
  );
}
