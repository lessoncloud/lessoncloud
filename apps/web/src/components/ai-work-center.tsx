'use client';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, X } from 'lucide-react';
import type { HarnessStepView } from '@void-space/types';
import { apiFetch } from '../lib/api';
import { HarnessApprovals } from './harness-approvals';
const HarnessArtifacts = dynamic(
  () => import('./harness-artifacts').then((m) => m.HarnessArtifacts),
  {
    loading: () => <p role="status">Loading created work…</p>,
  },
);

export function AiWorkCenterDialog({
  open,
  onClose,
  onAttentionChange,
}: {
  open: boolean;
  onClose: () => void;
  onAttentionChange: (count: number) => void;
}) {
  const [tab, setTab] = useState<'attention' | 'results'>('attention');
  const dialog = useRef<HTMLDialogElement>(null);
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ['harness-approvals'],
    queryFn: () => apiFetch<{ steps: HarnessStepView[] }>('/learning/harness/approvals'),
    enabled: open,
    staleTime: 10_000,
    refetchInterval: open ? 10_000 : false,
  });
  const steps = query.data?.steps ?? [];
  const attention = steps.filter((s) => ['failed', 'awaiting_approval'].includes(s.status)).length;
  const signature = steps.map((s) => `${s.id}:${s.status}:${s.revision}`).join('|');
  const previousSignature = useRef('');
  useEffect(() => onAttentionChange(attention), [attention, onAttentionChange]);
  useEffect(() => {
    if (!signature || signature === previousSignature.current) return;
    const hadPreviousData = previousSignature.current !== '';
    previousSignature.current = signature;
    if (!hadPreviousData) return;
    for (const key of [
      'agent-task',
      'agent-thread',
      'learning-task',
      'lesson-agent-task',
      'annotation-run',
    ])
      void cache.invalidateQueries({ queryKey: [key] });
  }, [cache, signature]);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="ai-work-dialog"
      aria-labelledby="ai-work-title"
      onCancel={onClose}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header>
        <div>
          <h2 id="ai-work-title">Your AI work</h2>
          <p>Review requests and return to what you created.</p>
        </div>
        <button type="button" aria-label="Close AI work" onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      <div className="ai-work-tabs" role="group" aria-label="AI work view">
        <button
          type="button"
          aria-pressed={tab === 'attention'}
          onClick={() => setTab('attention')}
        >
          Requests {attention > 0 ? `(${attention})` : ''}
        </button>
        <button type="button" aria-pressed={tab === 'results'} onClick={() => setTab('results')}>
          Created work
        </button>
      </div>
      {open && (
        <div className="ai-work-dialog-body">
          {tab === 'attention' ? (
            <>
              {query.isPending && <p role="status">Loading requests…</p>}
              {query.error && (
                <p role="alert">
                  Requests could not load.{' '}
                  <button type="button" onClick={() => void query.refetch()}>
                    Try again
                  </button>
                </p>
              )}
              {!query.isPending && !query.error && steps.length === 0 && (
                <div className="ai-work-empty">
                  <Activity size={28} />
                  <h3>Nothing needs your attention</h3>
                  <p>Requests to approve or retry will appear here.</p>
                </div>
              )}
              <HarnessApprovals steps={steps} />
            </>
          ) : (
            <HarnessArtifacts />
          )}
        </div>
      )}
    </dialog>
  );
}

export function AiWorkCenter() {
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [attention, setAttention] = useState(0);
  return (
    <>
      <button
        type="button"
        className="ai-work-trigger"
        aria-label={attention ? `AI work · ${attention} requests need attention` : 'AI work'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
      >
        <Activity size={16} />
        <span>AI work</span>
        {attention > 0 && <span className="ai-work-count">{attention}</span>}
      </button>
      {loaded && (
        <AiWorkCenterDialog
          open={open}
          onClose={() => setOpen(false)}
          onAttentionChange={setAttention}
        />
      )}
    </>
  );
}
