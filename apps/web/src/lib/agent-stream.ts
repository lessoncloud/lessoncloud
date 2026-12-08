export interface AgentReplyStream {
  taskId: string;
  attemptId: string;
  text: string;
  sequence: number;
  finished: boolean;
}
/** Poll snapshots recover missed deltas without joining different provider attempts. */
export function visibleAgentReply(
  current: AgentReplyStream | null,
  taskId: string,
  snapshot?: { partialResponse?: string; streamAttemptId?: string },
) {
  if (current?.taskId !== taskId) return snapshot?.partialResponse ?? '';
  if (
    snapshot?.streamAttemptId === current.attemptId &&
    (snapshot.partialResponse?.length ?? 0) > current.text.length
  )
    return snapshot.partialResponse!;
  return current.text;
}
/** Stable event IDs deduplicate reconnects; fallback attempts replace, never concatenate. */
export function applyAgentReplyEvent(
  current: AgentReplyStream | null,
  taskId: string,
  sequence: number,
  value: unknown,
): AgentReplyStream | null {
  if (!Number.isSafeInteger(sequence) || sequence < 1 || !value || typeof value !== 'object')
    return current;
  const event = value as Record<string, unknown>;
  if (typeof event.attemptId !== 'string' || event.attemptId.length > 100) return current;
  const same = current?.taskId === taskId;
  if (same && sequence <= current.sequence) return current;
  if (event.type === 'text-start')
    return { taskId, attemptId: event.attemptId, text: '', sequence, finished: false };
  if (!same || current.attemptId !== event.attemptId) return current;
  if (
    event.type === 'text-delta' &&
    typeof event.delta === 'string' &&
    current.text.length + event.delta.length <= 16000
  )
    return { ...current, text: current.text + event.delta, sequence };
  if (event.type === 'text-end') return { ...current, sequence, finished: true };
  return current;
}
