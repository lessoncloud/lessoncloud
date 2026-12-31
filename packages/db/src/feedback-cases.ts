/**
 * Owner, priority, replies and internal notes for feedback (`feedback_cases`, `feedback_messages`,
 * migration 20). The message itself is the `audit_logs` row with the same id.
 */
import { gatewayQuery } from './db-gateway';

let ready = false;
/** False until migration 20 has been run. */
export async function feedbackCasesReady(): Promise<boolean> {
  if (ready) return true;
  const [r] = await gatewayQuery([
    {
      sql: `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('feedback_cases', 'feedback_messages')`,
      params: [],
    },
  ]);
  return (ready = Number(r?.rows?.[0]?.[0] ?? 0) === 2);
}
