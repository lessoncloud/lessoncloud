import { Badge, type Tone } from '@/components/ui';
import { dateOnly, plural } from '@/lib/format';
import type { PrivacyRequest } from '@/server/privacy';

const STATUS: Record<string, [Tone, string]> = {
  open: ['warn', 'Needs a reply'],
  erasing: ['warn', 'Closing now'],
  done: ['good', 'Done'],
  declined: ['plain', 'Declined'],
  cancelled: ['plain', 'Cancelled'],
};
export function RequestStatus({ request: r }: { request: PrivacyRequest }) {
  if (r.status === 'scheduled' && r.scheduledFor) return <Badge tone="brand">Closes {dateOnly(r.scheduledFor)}</Badge>;
  const [tone, label] = STATUS[r.status] ?? ['plain', r.status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Due({ at }: { at: string | null }) {
  if (!at) return <>None</>;
  const days = Math.ceil((Date.parse(at) - Date.now()) / 86_400_000);
  if (days < 0) return <Badge tone="bad">{plural(-days, 'day')} late</Badge>;
  return <span className="inline-flex items-center gap-2">{dateOnly(at)}{days <= 7 && <Badge tone="warn">{days ? `${plural(days, 'day')} left` : 'Today'}</Badge>}</span>;
}
