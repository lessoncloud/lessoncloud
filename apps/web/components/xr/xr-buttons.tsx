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
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { brandQr } from '../../lib/brand-qr';
import type { XRKit } from './xr-kit';
import { ARCubeIcon, VRARIcon, VRHeadsetIcon } from './xr-icons';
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
  const { support, mode } = kit;
  if (mode !== 'none') return null;
  const vr = support.vr || support.cardboard;
  const ar = support.ar || support.quickLook;
  if (!vr && !ar && !support.handoff) return null;
  return (
    <>
      <div className={`${s.buttons} ${className ?? ''}`} role="group" aria-label="Immersive view">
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
      </div>
      {qr && <HandoffDialog note={handoffNote} link={handoffUrl} onClose={() => setQr(false)} />}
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

/** A QR code for this page, to open it on a phone or headset. */
function HandoffDialog({ note, link, onClose }: { note?: string; link?: string; onClose: () => void }) {
  const [svg, setSvg] = useState('');
  const url = link ?? (typeof window === 'undefined' ? '' : window.location.href);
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
  const steps = [
    {
      icon: <VRHeadsetIcon size={20} aria-hidden />,
      title: 'Headset',
      note: 'Quest, Pico, Vision Pro',
      text: (
        <>
          Open this page in the headset&apos;s browser and choose <b>VR</b> or <b>AR</b>.
        </>
      ),
    },
    {
      icon: <Smartphone size={18} aria-hidden />,
      title: 'Phone in Cardboard',
      text: (
        <>
          Scan, choose <b>Cardboard</b>, turn the phone sideways into the viewer. Look at a label to
          open it.
        </>
      ),
    },
    {
      icon: <ARCubeIcon size={20} aria-hidden />,
      title: 'AR on a phone or tablet',
      text: (
        <>
          Scan, choose <b>AR</b>, point at the floor or a table and tap.
        </>
      ),
    },
  ];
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
          <p>Same page, same model, in VR or AR.</p>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={(e) => e.currentTarget.closest('dialog')?.close()}
        >
          <X size={18} />
        </button>
      </header>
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
            {steps.map((step) => (
              <li key={step.title}>
                <span className={s.stepIcon}>{step.icon}</span>
                <div>
                  <strong>
                    {step.title}
                    {step.note && <small> · {step.note}</small>}
                  </strong>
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
