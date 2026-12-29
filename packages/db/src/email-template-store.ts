/**
 * Admin edits to email templates, read from `email_templates` (migration 11). A missing row means
 * the default wording. Cached for a minute per server instance, so a busy sign-up page doesn't
 * query it for every email; an admin edit shows up within that minute.
 */
import { gatewayQuery } from './db-gateway';
import type { EmailTemplateOverride } from './email-templates';

const TTL_MS = 60_000;
let cache: { at: number; rows: Map<string, EmailTemplateOverride> } | null = null;

export async function emailOverrides(): Promise<Map<string, EmailTemplateOverride>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.rows;
  const rows = new Map<string, EmailTemplateOverride>();
  try {
    const [result] = await gatewayQuery([
      { sql: 'SELECT template_key,subject,heading,body,button_label,note,enabled FROM email_templates', params: [] },
    ]);
    for (const row of (result?.rows ?? []) as (string | number | null)[][]) {
      const [key, subject, heading, body, buttonLabel, note, enabled] = row;
      rows.set(String(key), {
        subject: subject as string | null,
        heading: heading as string | null,
        body: body as string | null,
        buttonLabel: buttonLabel as string | null,
        note: note as string | null,
        enabled: enabled === null ? null : Number(enabled) === 1,
      });
    }
  } catch (error) {
    // Before migration 11 the table doesn't exist: send the defaults.
    console.warn('[email] template overrides unavailable', (error as Error).message);
  }
  cache = { at: Date.now(), rows };
  return rows;
}

export function forgetEmailOverrides(): void {
  cache = null;
}
