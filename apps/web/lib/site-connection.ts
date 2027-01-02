import { canReach, createConnection } from './connection';

export const connection = createConnection(canReach(`${process.env.NEXT_PUBLIC_API_BASE_URL ?? '/api/v1'}/status`));
