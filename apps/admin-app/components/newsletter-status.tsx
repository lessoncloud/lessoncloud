import type { IssueStatus } from '@/server/newsletters';
import { Badge, type Tone } from './ui';

const LOOK: Record<IssueStatus, [Tone, string]> = {
  writing: ['brand', 'Leo is writing'],
  draft: ['warn', 'Needs your approval'],
  approved: ['good', 'Approved'],
  sending: ['brand', 'Partly sent'],
  sent: ['good', 'Sent'],
  failed: ['bad', 'Couldn’t be written'],
  cancelled: ['plain', 'Cancelled'],
};
export function issueBadge(status: IssueStatus, drawing: boolean) {
  const [tone, label] = drawing && status === 'draft' ? (['brand', 'Drawing the banner'] as const) : LOOK[status];
  return <Badge tone={tone}>{label}</Badge>;
}
