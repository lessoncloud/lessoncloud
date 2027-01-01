'use client';
/**
 * Augmented reality for a 3D model, using each phone's built-in AR viewer:
 * Scene Viewer on Android (given the GLB's URL) and AR Quick Look on iPhone and iPad (given a
 * USDZ file made here from the GLB). A computer shows a QR code to open the model on a phone.
 */
import { useEffect, useState } from 'react';
import { Copy, ExternalLink, Smartphone, X } from 'lucide-react';
import { brandQr } from '../lib/brand-qr';
import { action } from './learning-ui';

export type ArPlatform = 'ios' | 'android' | null;

/** The phone's AR viewer, or null on a computer. */
export function arPlatform(): ArPlatform {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch tells them apart.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return 'ios';
  if (/Android/.test(ua)) return 'android';
  return null;
}

/** Opens the model in the phone's AR viewer. `glbUrl` must be reachable without signing in. */
export async function launchAr(glbUrl: string, title: string) {
  (await prepareAr(glbUrl, title))();
}

/** Gets the phone's AR viewer ready. Call what it returns inside a tap, and it opens at once. */
export async function prepareAr(glbUrl: string, title: string): Promise<() => void> {
  const url = new URL(glbUrl, window.location.href).href;
  const platform = arPlatform();
  if (platform === 'android') {
    // Without an AR viewer the phone comes back here, to the ordinary page and not to the start page again.
    const back = new URL(window.location.href);
    back.searchParams.delete('ar');
    const fallback = encodeURIComponent(back.href);
    const params = new URLSearchParams({ file: url, mode: 'ar_preferred', title });
    return () => {
      window.location.href =
        `intent://arvr.google.com/scene-viewer/1.0?${params}#Intent;scheme=https;` +
        `package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;` +
        `S.browser_fallback_url=${fallback};end;`;
    };
  }
  if (platform === 'ios') {
    const [{ GLTFLoader }, { USDZExporter }, { withSpecularGlossiness }] = await Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/exporters/USDZExporter.js'),
      import('../lib/gltf-specular'),
    ]);
    const gltf = await withSpecularGlossiness(new GLTFLoader()).loadAsync(url);
    const usdz = await new USDZExporter().parseAsync(gltf.scene);
    const blob = new Blob([usdz as Uint8Array<ArrayBuffer>], { type: 'model/vnd.usdz+zip' });
    const link = document.createElement('a');
    // Quick Look only opens links marked rel="ar" that contain an image.
    link.rel = 'ar';
    link.href = URL.createObjectURL(blob);
    link.appendChild(document.createElement('img'));
    return () => link.click();
  }
  throw new Error('Augmented reality opens on a phone or tablet.');
}

/** A QR code that opens the model's AR view on a phone, with the link to copy. */
export function ArQrDialog({
  url,
  title,
  onClose,
}: {
  url: string;
  title: string;
  onClose: () => void;
}) {
  const [qr, setQr] = useState(''),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    let active = true;
    void brandQr(url)
      .then((svg) => active && setQr(svg))
      .catch(() => active && setQr(''));
    return () => {
      active = false;
    };
  }, [url]);
  return (
    <dialog
      className="model-share-dialog"
      aria-label={`View ${title} in augmented reality`}
      ref={(dialog) => {
        if (dialog && !dialog.open) dialog.showModal();
      }}
      onClose={onClose}
    >
      <header>
        <h2>
          <Smartphone size={16} aria-hidden /> View in your space
        </h2>
        <button
          type="button"
          aria-label="Close"
          onClick={(e) => e.currentTarget.closest('dialog')?.close()}
        >
          <X size={16} />
        </button>
      </header>
      <p>
        Scan with a phone or tablet camera, tap <strong>Start AR</strong> and place{' '}
        {title} in the room. Works on Android with Google Play Services for AR, and on iPhone and
        iPad.
      </p>
      {qr ? (
        // SVG generated locally from the link.
        <div className="model-share-qr" aria-hidden dangerouslySetInnerHTML={{ __html: qr }} />
      ) : (
        <div className="model-share-qr" aria-hidden />
      )}
      <div className="model-share-row">
        <input readOnly value={url} aria-label="AR link" onFocus={(e) => e.target.select()} />
        <button
          type="button"
          className={action}
          onClick={() =>
            void navigator.clipboard.writeText(url).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            })
          }
        >
          <Copy size={15} aria-hidden /> {copied ? 'Copied' : 'Copy'}
        </button>
        <a className={action} href={url} target="_blank" rel="noreferrer">
          <ExternalLink size={15} aria-hidden /> Open
        </a>
      </div>
      <small>Anyone with this link can view the model. Stop sharing it from Share.</small>
    </dialog>
  );
}

/** The read-only page a model share link opens. */
export function sharedModelUrl(code: string, ar = false) {
  return `${window.location.origin}/learn/models/${encodeURIComponent(code)}${ar ? '?ar=1' : ''}`;
}

/** Share a model by link: copy, open, QR code, and stop sharing. */
export function ModelShareDialog({
  code,
  title,
  about,
  busy,
  onStop,
  onClose,
}: {
  code: string;
  title: string;
  /** What people with the link can do; the default describes a labelled model. */
  about?: string;
  busy?: boolean;
  onStop: () => void;
  onClose: () => void;
}) {
  const url = sharedModelUrl(code);
  const [qr, setQr] = useState(''),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    let active = true;
    void brandQr(url)
      .then((svg) => active && setQr(svg))
      .catch(() => active && setQr(''));
    return () => {
      active = false;
    };
  }, [url]);
  return (
    <dialog
      className="model-share-dialog"
      aria-label={`Share ${title}`}
      ref={(dialog) => {
        if (dialog && !dialog.open) dialog.showModal();
      }}
      onClose={onClose}
    >
      <header>
        <h2>Share {title}</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={(e) => e.currentTarget.closest('dialog')?.close()}
        >
          <X size={16} />
        </button>
      </header>
      <p>
        {about ??
          'Anyone with this link can explore the model and its labels, without signing in. They can’t edit it, and they always see your latest saved labels.'}
      </p>
      {qr ? (
        <div className="model-share-qr" aria-hidden dangerouslySetInnerHTML={{ __html: qr }} />
      ) : (
        <div className="model-share-qr" aria-hidden />
      )}
      <div className="model-share-row">
        <input readOnly value={url} aria-label="Model link" onFocus={(e) => e.target.select()} />
        <button
          type="button"
          className={action}
          onClick={() =>
            void navigator.clipboard.writeText(url).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            })
          }
        >
          <Copy size={15} aria-hidden /> {copied ? 'Copied' : 'Copy link'}
        </button>
        <a className={action} href={url} target="_blank" rel="noreferrer">
          <ExternalLink size={15} aria-hidden /> Open
        </a>
      </div>
      <button type="button" className="model-share-stop" disabled={busy} onClick={onStop}>
        Stop sharing
      </button>
    </dialog>
  );
}
