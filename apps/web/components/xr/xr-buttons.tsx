'use client';
/**
 * The buttons that start VR or AR, the AR controls shown over the camera view, the Cardboard exit
 * button, and the QR code that opens the same page on a phone or headset.
 */
import {
  Check,
  Copy,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Move,
  QrCode,
  RotateCcw,
  RotateCw,
  ScanLine,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { brandQr } from '../../lib/brand-qr';
import { xrLink, type XRWant } from '../../lib/xr-link';
import type { XRKit } from './xr-kit';
import { ARCubeIcon, VRARIcon, VRHeadsetIcon } from './xr-icons';
import { viewIndex, XRStart } from './xr-start';
import s from './xr.module.css';

/** "View in VR", "View in AR" and "Open on phone / headset", as this device allows. */
export function XRButtons({
  kit,
  className,
  compact,
  handoffNote,
  handoffUrl,
}: {
  kit: XRKit;
  className?: string;
  compact?: boolean;
  /** Shown with the QR code when this page won't open as it is on another device. */
  handoffNote?: string;
  /** What the QR code opens, when it isn't this page. */
  handoffUrl?: string;
}) {
  const [qr, setQr] = useState(false);
  const mark = useRef<HTMLSpanElement>(null);
  const { support, mode } = kit;
  const vr = support.vr || support.cardboard;
  const ar = support.ar || support.quickLook;
  const shown = mode === 'none' && (vr || ar || support.handoff);
  return (
    <>
      <span ref={mark} data-xr-view hidden />
      <XRStart kit={kit} mark={mark} />
      {shown && <div className={`${s.buttons} ${className ?? ''}`} role="group" aria-label="Immersive view">
        {vr && (
          <button
            type="button"
            onClick={() => void kit.enterVR()}
            title={support.vr ? 'View in VR' : 'View with Cardboard'}
          >
            <VRHeadsetIcon size={18} aria-hidden />
            {!compact && <span>{support.vr ? 'VR' : 'Cardboard'}</span>}
          </button>
        )}
        {ar && (
          <button
            type="button"
            onClick={() => void kit.enterAR()}
            disabled={kit.busy}
            title="View in your space (AR)"
          >
            <ARCubeIcon size={18} aria-hidden />
            {!compact && <span>{kit.busy ? 'Preparing…' : 'AR'}</span>}
          </button>
        )}
        {support.handoff && (
          <button type="button" onClick={() => setQr(true)} title="Open on a phone or headset">
            <VRARIcon size={18} aria-hidden />
            {!compact && <span>VR / AR</span>}
          </button>
        )}
      </div>}
      {shown && qr && <HandoffDialog note={handoffNote} link={handoffUrl} view={viewIndex(mark.current)} onClose={() => setQr(false)} />}
    </>
  );
}

/** Controls over the camera view in AR, and the exit button in Cardboard. Render it anywhere. */
export function XROverlay({ kit, children }: { kit: XRKit; children?: ReactNode }) {
  const [root, setRoot] = useState<Element | null>(null);
  useEffect(() => setRoot(document.getElementById('lc-xr-overlay')), [kit.mode]);

  if (kit.mode === 'cardboard')
    return createPortal(
      <button type="button" className={s.cardboardExit} onClick={() => void kit.exit()}>
        <X size={18} aria-hidden /> Exit
      </button>,
      document.body,
    );
  if (kit.mode !== 'ar' || !kit.overlay || !root) return null;
  return createPortal(
    // Taps on these controls must not also place the model in the room.
    <div
      className={s.overlay}
      ref={(el) => {
        if (el && !el.dataset.xrGuard) {
          el.dataset.xrGuard = '1';
          el.addEventListener('beforexrselect', (e) => {
            if ((e.target as HTMLElement).closest('button, input, select, label'))
              e.preventDefault();
          });
        }
      }}
    >
      <div className={s.hint} aria-live="polite">
        {kit.placed
          ? 'Walk around it, or use the buttons below.'
          : 'Point at the floor or a table, then tap to place.'}
      </div>
      {children && kit.placed && <div className={s.overlayPanel}>{children}</div>}
      <div className={s.bar}>
        {kit.placed && (
          <>
            <button type="button" onClick={() => kit.turn(-30)} aria-label="Turn left">
              <RotateCcw size={18} />
            </button>
            <button type="button" onClick={() => kit.turn(30)} aria-label="Turn right">
              <RotateCw size={18} />
            </button>
            <button type="button" onClick={() => kit.scaleBy(0.8)} aria-label="Smaller">
              −
            </button>
            <button type="button" onClick={() => kit.scaleBy(1.25)} aria-label="Bigger">
              +
            </button>
            <button
              type="button"
              className={s.toggle}
              onClick={() => kit.setSize(kit.size === 'table' ? 'real' : 'table')}
            >
              {kit.size === 'table' ? 'Real size' : 'Table size'}
            </button>
            <button type="button" onClick={() => kit.setPlaced(false)} aria-label="Move">
              <Move size={18} />
            </button>
          </>
        )}
        <button type="button" className={s.exit} onClick={() => void kit.exit()}>
          <LogOut size={16} aria-hidden /> Exit
        </button>
      </div>
    </div>,
    root,
  );
}

const CHOICES = {
  ar: {
    label: 'AR',
    about: 'In your room',
    steps: [
      { title: 'Scan with a phone or tablet', text: 'The start page opens with the model ready.' },
      { title: 'Tap the screen', text: 'One tap starts AR. Phones don’t let a link open the camera without it.' },
      { title: 'Place it', text: 'Point at the floor or a table and tap. On an iPhone it opens in Apple’s viewer.' },
    ],
  },
  vr: {
    label: 'VR',
    about: 'Headset or Cardboard',
    steps: [
      { title: 'Scan with the phone', text: 'On a headset, open the copied link in its browser instead.' },
      { title: 'Tap the screen', text: 'One tap starts VR. Allow motion access if the phone asks.' },
      { title: 'Look around', text: 'Put the phone sideways into the viewer. Look at a label to open it.' },
    ],
  },
} as const;

/** A QR code that opens this view's AR or VR start page on a phone or headset. */
function HandoffDialog({ note, link, view, onClose }: { note?: string; link?: string; view: number; onClose: () => void }) {
  const [svg, setSvg] = useState('');
  const [want, setWant] = useState<XRWant>('ar');
  // Another page (a public link) has its own count of 3D views.
  const url = typeof window === 'undefined' ? '' : xrLink(link ?? window.location.href, want, link ? 0 : view);
  useEffect(() => {
    let alive = true;
    void brandQr(url)
      .then((out) => alive && setSvg(out))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [url]);
  const [copied, setCopied] = useState(false);
  const [big, setBig] = useState(false);
  // Rendered on <body> so the page's own dialog styles (Scene Builder, lessons) don't stretch it.
  return createPortal(
    <dialog
      className={s.dialog}
      data-big={big || undefined}
      aria-label="Open in VR or AR"
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <header className={s.dialogHead}>
        <span className={s.dialogIcon} aria-hidden>
          <QrCode size={18} />
        </span>
        <div>
          <h2>Open on a phone or headset</h2>
          <p>Scan, tap once, and you’re in.</p>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={(e) => e.currentTarget.closest('dialog')?.close()}
        >
          <X size={18} />
        </button>
      </header>
      <div className={s.choices} role="group" aria-label="What the code opens">
        {(['ar', 'vr'] as const).map((id) => (
          <button key={id} type="button" aria-pressed={want === id} onClick={() => setWant(id)}>
            {id === 'ar' ? <ARCubeIcon size={18} aria-hidden /> : <VRHeadsetIcon size={18} aria-hidden />}
            <strong>{CHOICES[id].label}</strong>
            <span>{CHOICES[id].about}</span>
          </button>
        ))}
      </div>
      <div className={s.dialogBody}>
        <figure className={s.qrCard}>
          {/* SVG made locally from this page's address. Click it to show it large, for scanning across a room. */}
          <button
            type="button"
            className={s.qr}
            aria-label={big ? 'Make the code smaller' : 'Make the code bigger'}
            title={big ? 'Make the code smaller' : 'Make the code bigger'}
            onClick={() => setBig(!big)}
          >
            <span aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
          </button>
          <div className={s.qrActions}>
            <button type="button" className={s.copy} onClick={() => setBig(!big)}>
              {big ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
              {big ? 'Smaller code' : 'Bigger code'}
            </button>
          </div>
          <figcaption>
            <ScanLine size={14} aria-hidden /> Scan with the phone&apos;s camera
          </figcaption>
          <button
            type="button"
            className={s.copy}
            onClick={() =>
              void navigator.clipboard
                ?.writeText(url)
                .then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                })
                .catch(() => undefined)
            }
          >
            {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
            {copied ? 'Link copied' : 'Copy link for a headset'}
          </button>
        </figure>
        {!big && (
          <ol className={s.steps}>
            {CHOICES[want].steps.map((step, i) => (
              <li key={step.title}>
                <span className={s.stepIcon}>{i + 1}</span>
                <div>
                  <strong>{step.title}</strong>
                  <p>{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
      <footer className={s.dialogFoot}>
        <Lock size={13} aria-hidden />
        {note ??
          'Private lessons and simulations don’t need publishing. Sign in on the other device with this same account.'}
      </footer>
    </dialog>,
    document.body,
  );
}
