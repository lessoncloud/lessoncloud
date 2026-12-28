'use client';

import dynamic from 'next/dynamic';
import { Sparkles, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { LoadingState } from './orbit-loader';

const Wizard = dynamic(() => import('./lesson-wizard').then((m) => m.LessonWizard), {
  loading: () => <LoadingState variant="block" label="Opening lesson creator…" />,
});

export function LessonDialog({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!open) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="lesson-dialog"
      aria-labelledby="lesson-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <header className="flex items-center gap-3 border-b border-hairline bg-white px-5 py-3">
        <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-400 to-indigo-700 text-white shadow-sm">
          <Sparkles size={19} aria-hidden />
        </span>
        <h2
          id="lesson-dialog-title"
          className="mr-auto text-base font-bold tracking-tight text-ink"
        >
          Create lesson
        </h2>
        <button
          type="button"
          aria-label="Close lesson creator"
          onClick={onDismiss}
          className="grid size-10 place-items-center rounded-full text-ink-dim transition-colors hover:bg-deeper hover:text-ink"
        >
          <X size={20} aria-hidden />
        </button>
      </header>
      <div data-lesson-body="">
        <Wizard guided />
      </div>
    </dialog>
  );
}
