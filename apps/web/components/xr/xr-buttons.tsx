'use client';
/**
 * The buttons that start VR or AR, the AR controls shown over the camera view, the Cardboard exit
 * button, and the QR code that opens the same page on a phone or headset.
 */
import { Cuboid, Glasses, LogOut, Move, QrCode, RotateCcw, RotateCw, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { XRKit } from './xr-kit';
import s from './xr.module.css';

/** "View in VR", "View in AR" and "Open on phone / headset", as this device allows. */
export function XRButtons({ kit, className, compact }: { kit: XRKit; className?: string; compact?: boolean }) {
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
          <button type="button" onClick={() => void kit.enterVR()} title={support.vr ? 'View in VR' : 'View with Cardboard'}>
            <Glasses size={16} aria-hidden />
            {!compact && <span>{support.vr ? 'VR' : 'Cardboard'}</span>}
          </button>
        )}
        {ar && (
          <button type="button" onClick={() => void kit.enterAR()} disabled={kit.busy} title="View in your space (AR)">
            <Cuboid size={16} aria-hidden />
            {!compact && <span>{kit.busy ? 'Preparing…' : 'AR'}</span>}
          </button>
        )}
        {support.handoff && (
          <button type="button" onClick={() => setQr(true)} title="Open on a phone or headset">
            <QrCode size={16} aria-hidden />
            {!compact && <span>VR / AR</span>}
          </button>
        )}
      </div>
      {qr && <HandoffDialog onClose={() => setQr(false)} />}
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
            if ((e.target as HTMLElement).closest('button, input, select, label')) e.preventDefault();
          });
        }
      }}
    >
      <div className={s.hint} aria-live="polite">
        {kit.placed ? 'Walk around it, or use the buttons below.' : 'Point at the floor or a table, then tap to place.'}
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
            <button type="button" className={s.toggle} onClick={() => kit.setSize(kit.size === 'table' ? 'real' : 'table')}>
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
function HandoffDialog({ onClose }: { onClose: () => void }) {
  const [svg, setSvg] = useState('');
  const url = typeof window === 'undefined' ? '' : window.location.href;
  useEffect(() => {
    let alive = true;
    void import('qrcode')
      .then((QR) => QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }))
      .then((out) => alive && setSvg(out))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [url]);
  return (
    <dialog
      className={s.dialog}
      aria-label="Open in VR or AR"
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onClose={onClose}
    >
      <header>
        <h2>Open on a phone or headset</h2>
        <button type="button" aria-label="Close" onClick={(e) => e.currentTarget.closest('dialog')?.close()}>
          <X size={16} />
        </button>
      </header>
      {/* SVG made locally from this page's address. */}
      <div className={s.qr} aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
      <ul>
        <li>
          <strong>Headset</strong> (Quest, Pico, Vision Pro): open this page in the headset&apos;s browser and choose <em>VR</em> or <em>AR</em>.
        </li>
        <li>
          <strong>Phone in Cardboard:</strong> scan the code, choose <em>Cardboard</em> or <em>VR</em>, turn the phone sideways and put it in the
          viewer. Look at a label for a moment to open it.
        </li>
        <li>
          <strong>AR on a phone or tablet:</strong> scan, choose <em>AR</em>, point at the floor or a table and tap.
        </li>
      </ul>
      <small>Private lessons and scenes ask you to sign in on the other device.</small>
    </dialog>
  );
}
