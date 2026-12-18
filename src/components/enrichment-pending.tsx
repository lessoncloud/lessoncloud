'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { Button } from './ui/button';

interface PendingStep {
  id: string;
  runId: string;
  kind: string;
  status: string;
  revision: number;
  manifestHash: string;
  intent: { versionId?: string } | null;
}

/**
 * AI tag and description suggestions run as a governed harness step. When that step waits for
 * the uploader's approval, say so here — with the approval itself — instead of an endless
 * "pending" that gives no hint where to act.
 */
export function EnrichmentPending({ versionId }: { versionId?: string }) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const approvals = useQuery({
    queryKey: ['harness-approvals'],
    queryFn: () => apiFetch<{ steps: PendingStep[] }>('/learning/harness/approvals'),
    enabled: !!versionId,
    refetchInterval: 5000,
  });
  const step = approvals.data?.steps.find(
    (s) => s.kind === 'asset_enrich' && s.intent?.versionId === versionId,
  );
  if (step?.status === 'awaiting_approval')
    return (
      <div className="space-y-2 px-5 py-4 text-[13px] text-ink-dim">
        <p>
          AI tag and description suggestions are ready to run. They are saved beside your own
          metadata, and a reviewer decides whether to use them.
        </p>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await apiFetch(`/learning/agent/runs/${step.runId}/steps/${step.id}/approval`, {
                method: 'POST',
                body: {
                  decision: 'approve',
                  revision: step.revision,
                  manifestHash: step.manifestHash,
                  requestKey: crypto.randomUUID(),
                },
              });
              await cache.invalidateQueries({ queryKey: ['harness-approvals'] });
            } catch (e) {
              setError(e instanceof Error ? e.message : 'The approval could not be saved.');
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Approving…' : 'Generate AI suggestions'}
        </Button>
        {error && <p role="alert">{error}</p>}
      </div>
    );
  if (step?.status === 'failed')
    return (
      <p role="alert" className="px-5 py-4 text-[13px] text-ink-dim">
        AI suggestions could not be created. Review the request in AI work to retry.
      </p>
    );
  return (
    <div className="animate-dot-pulse font-mono text-[12px] text-ink-dim px-5 py-4">
      Enrichment pending…
    </div>
  );
}
