import { createHmac } from 'node:crypto';

/** The secret part of a public link to a library model or simulation (see model-shares.ts). */
export const shareSecret = (key: string, modelId: string, nonce: string) =>
  createHmac('sha256', key).update(`model-share:${modelId}:${nonce}`).digest('hex').slice(0, 40);

export const shareCode = (key: string, tenantId: string, id: string, nonce: string) =>
  `${tenantId}.${id}.${shareSecret(key, id, nonce)}`;
