/** Whether `admin_approvals` (migration 17) exists. The admin app holds the rules, in `server/approvals.ts`. */
import { gatewayQuery } from './db-gateway';

let ready = false;
/** False until migration 17 has been run; the changes it guards then work without a second approval. */
export async function approvalsReady(): Promise<boolean> {
  if (ready) return true;
  const [r] = await gatewayQuery([
    { sql: `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'admin_approvals'`, params: [] },
  ]);
  return (ready = Number(r?.rows?.[0]?.[0] ?? 0) === 1);
}
