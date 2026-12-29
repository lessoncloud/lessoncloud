'use client';
/** The Simulation builder's Share button: public link, public listing, library copy and GLB export in one menu. */
import { Download, Globe2, Library, Link2, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import css from './experience-studio.module.css';

export function SceneShareMenu({
  inLibrary,
  isPublic,
  isListed,
  disabled,
  onLibrary,
  onLink,
  onListing,
  onExport,
}: {
  inLibrary: boolean;
  isPublic: boolean;
  isListed: boolean;
  disabled: boolean;
  onLibrary: () => void;
  onLink: () => void;
  onListing: () => void;
  onExport: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const item = (icon: ReactNode, label: string, hint: string, act: () => void) => (
    <button
      type="button"
      onClick={() => {
        setOpen(false);
        act();
      }}
    >
      {icon}
      <span>
        <b>{label}</b>
        <small>{hint}</small>
      </span>
    </button>
  );
  return (
    <div className={css.share} ref={root}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <Share2 />
        Share
      </button>
      {open && (
        <div className={css.shareMenu} role="group" aria-label="Share">
          {item(
            <Link2 />,
            'Public link',
            isPublic ? 'On. Copy it, show the QR code or stop sharing' : 'Anyone with the link can open it, without signing in',
            onLink,
          )}
          {item(
            <Globe2 />,
            'Public listing',
            isListed ? 'On. Everyone can find it in the galleries' : 'Show it in the Experience Gallery and Explore for everyone',
            onListing,
          )}
          {item(
            <Library />,
            inLibrary ? 'Update in Library' : 'Save to Library',
            'Use it in lessons and open it on your other devices',
            onLibrary,
          )}
          {item(<Download />, 'Export .glb', 'One file with everything in it, for offline use', onExport)}
        </div>
      )}
    </div>
  );
}

/** Confirms showing a simulation to everyone, or taking it out of the galleries. */
export function ListingDialog({
  listed,
  author,
  busy,
  onChange,
  onClose,
}: {
  listed: boolean;
  author: string;
  busy: boolean;
  onChange: (listed: boolean) => void;
  onClose: () => void;
}) {
  return (
    <dialog
      className={css.leave}
      aria-labelledby="listing-title"
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onClose={onClose}
    >
      <h2 id="listing-title">{listed ? 'This simulation is public' : 'List this simulation publicly?'}</h2>
      <p>
        {listed
          ? 'Everyone can find it in the Experience Gallery and on Explore, and opens your latest saved version. If you remove it, its public link keeps working until you turn that off.'
          : `Everyone will find it in the Experience Gallery and on Explore, under the name ${author}. They can open it and use its controls, but not edit it. Your later saves show there too.`}
      </p>
      {!listed && <p>List it only if you made its 3D models or are allowed to share them.</p>}
      <div>
        <button type="button" onClick={onClose}>
          {listed ? 'Close' : 'Cancel'}
        </button>
        <button type="button" className={listed ? undefined : css.primary} disabled={busy} onClick={() => onChange(!listed)}>
          {listed ? 'Remove from galleries' : 'List publicly'}
        </button>
      </div>
    </dialog>
  );
}

/** Asked when leaving the builder with changes that aren't saved. */
export function LeaveDialog({
  canSave,
  busy,
  onSave,
  onDiscard,
  onStay,
}: {
  canSave: boolean;
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  return (
    <dialog
      className={css.leave}
      aria-labelledby="leave-title"
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onClose={onStay}
    >
      <h2 id="leave-title">Save your changes?</h2>
      <p>This simulation has changes that aren’t saved. If you leave without saving, they’re lost.</p>
      <div>
        <button type="button" onClick={onStay}>
          Keep editing
        </button>
        <button type="button" disabled={busy} onClick={onDiscard}>
          Don’t save
        </button>
        {canSave && (
          <button type="button" className={css.primary} disabled={busy} onClick={onSave}>
            Save and leave
          </button>
        )}
      </div>
    </dialog>
  );
}
