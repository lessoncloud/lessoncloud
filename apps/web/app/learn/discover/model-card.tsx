'use client';
import { ModelLoading } from './model-loading';
import dynamic from 'next/dynamic';
import { useRef, useState, useEffect, useCallback } from 'react';
import type { Props } from './viewer';
import { Box, Scan, MapPin, X } from 'lucide-react';
const Viewer = dynamic(() => import('./viewer'), {
  ssr: false,
  // The card's own loader stays mounted while this chunk downloads, so the logo animates once.
  loading: () => null,
});
export default function ModelCard({
  uid,
  title,
  count,
  topic,
}: {
  uid: string;
  title: string;
  count: number;
  topic: string;
}) {
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [attempt, retry] = useState(0);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Props | null>(null);
  const [error, failed] = useState(false);
  const [load, setLoad] = useState<{ percent?: number; done: boolean }>({ done: false });
  const status = useCallback((s: { percent?: number; done: boolean }) => setLoad(s), []);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current!;
    el.showModal();
    const controller = new AbortController();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    fetch('/learn/discover/' + uid, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) failed(true);
      });
    return () => {
      controller.abort();
      document.body.style.overflow = previous;
      el.close();
    };
  }, [open, attempt]);
  function reload() {
    setData(null);
    setLoad({ done: false });
    failed(false);
    retry((n) => n + 1);
  }
  function close() {
    dialog.current?.close();
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    setOpen(false);
    setData(null);
    setLoad({ done: false });
    failed(false);
  }
  return (
    <>
      <button
        ref={trigger}
        aria-haspopup="dialog"
        className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-hairline bg-white text-left shadow-sm transition motion-safe:hover:-translate-y-1 hover:border-indigo-300 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-brand"
        onClick={() => setOpen(true)}
      >
        <span className="relative grid aspect-video w-full place-items-center overflow-hidden bg-slate-100">
          {!previewLoaded && !broken && (
            <span
              aria-hidden="true"
              className="absolute inset-0 grid place-items-center bg-gradient-to-br from-slate-100 to-indigo-100 text-indigo-300 motion-safe:animate-pulse"
            >
              <Box size={36} />
            </span>
          )}
          {broken ? (
            <Box className="text-slate-400" size={42} />
          ) : (
            <img
              loading="lazy"
              className="absolute inset-0 size-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-105"
              alt=""
              src={`/learn/discover/${uid}/preview`}
              onLoad={() => setPreviewLoaded(true)}
              onError={() => setBroken(true)}
            />
          )}
          <span className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-lg bg-slate-950/70 px-2 py-1 text-xs font-semibold text-white backdrop-blur-sm">
            <Box size={14} />
            3D
          </span>
        </span>
        <span className="flex w-full flex-1 flex-col gap-2 p-4">
          <span className="text-xs font-semibold text-brand">{topic}</span>
          <span className="mb-1 break-words text-[16px] text-ink font-semibold leading-snug">
            {title}
          </span>
          <span className="mt-auto flex items-center justify-between text-sm text-ink-dim">
            <span className="flex items-center gap-1.5">
              <MapPin size={15} />
              {count} {count === 1 ? 'marker' : 'markers'}
            </span>
            <span className="flex items-center gap-1.5 font-semibold text-brand">
              <Scan size={16} />
              View model
            </span>
          </span>
        </span>
      </button>
      {open && (
        <dialog
          ref={dialog}
          aria-label={title}
          onCancel={(event) => {
            if (event.target === event.currentTarget) {
              event.preventDefault();
              close();
            }
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
          className="relative m-auto has-[[data-expanded=true]]:h-dvh has-[[data-expanded=true]]:w-screen has-[[data-expanded=true]]:max-w-none has-[[data-expanded=true]]:rounded-none h-[86dvh] w-[94vw] max-h-none max-w-6xl overflow-hidden rounded-3xl bg-[radial-gradient(ellipse_at_center,#fff,#e5ebf6)] p-0 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm"
        >
          {data && <Viewer {...data} close={close} retry={reload} status={status} />}
          {!error && !load.done && <ModelLoading percent={load.percent} />}
          {!data && (
            <div className="grid h-full place-content-center">
              {error && (
                <div role="alert" className="text-center">
                  <p>Model unavailable.</p>
                  <button className="p-3 font-semibold text-brand" onClick={reload}>
                    Try again
                  </button>
                </div>
              )}
              <button
                className="absolute right-6 top-6 rounded-xl bg-white p-3 shadow"
                aria-label="Close viewer"
                onClick={close}
              >
                <X />
              </button>
            </div>
          )}
        </dialog>
      )}
    </>
  );
}
