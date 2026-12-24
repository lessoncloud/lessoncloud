import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/**
 * Proof that the server itself downloaded a GLB from Sketchfab for this user.
 *
 * The browser uploads a Sketchfab model to MSS itself (as the 3D Playground does), so the
 * server never sees the bytes it stores. To still label the stored model with its Sketchfab
 * ID, which is what lists it among the platform's 3D Experiences, the download route signs
 * {user, Sketchfab ID, SHA-256 of the file it served}. The upload is labelled only when it
 * carries a valid proof for the same user and the same file, so a browser cannot attach a
 * Sketchfab ID to an unrelated file.
 */
const payload = z.object({
  user: z.string().min(1).max(200),
  uid: z.string().regex(/^[a-f0-9]{32}$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  expires: z.number().int(),
  name: z.string().max(500),
  url: z.string().url().max(500),
  author: z.string().max(500),
  license: z.string().max(500),
  thumbnail: z.string().url().max(2000).nullable(),
  aiUseAllowed: z.boolean(),
});
export type SketchfabProof = z.infer<typeof payload>;

const PROOF_TTL_MS = 6 * 3600_000;

function sign(secret: string, body: string) {
  return createHmac('sha256', `sketchfab-proof:${secret}`).update(body).digest('base64url');
}

export function issueSketchfabProof(
  secret: string,
  fields: Omit<SketchfabProof, 'expires'>,
): string {
  const body = Buffer.from(
    JSON.stringify({ ...fields, expires: Date.now() + PROOF_TTL_MS }),
  ).toString('base64url');
  return `${body}.${sign(secret, body)}`;
}

/** The proof's contents if it is genuine, unexpired, and for this user and file; else null. */
export function readSketchfabProof(
  secret: string,
  token: string,
  user: string,
  sha256: string,
): SketchfabProof | null {
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(secret, body));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const proof = payload.parse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
    if (proof.user !== user || proof.sha256 !== sha256 || proof.expires < Date.now()) return null;
    return proof;
  } catch {
    return null;
  }
}
