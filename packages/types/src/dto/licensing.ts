import { z } from 'zod';

/** FR-9.1: Publish is only permitted on an 'approved' asset, with the terms it is listed under. */
export const publishAssetSchema = z.object({
  licenseType: z.enum(['CC0', 'CC-BY', 'CC-BY-SA', 'Commercial-Use', 'Internal-Only']),
  licenseTerms: z.string().max(4000).optional(),
});
export type PublishAssetInput = z.infer<typeof publishAssetSchema>;

/** FR-9.5: takedown — removes the public listing; the audit trail keeps the history. */
export const revokeLicenseSchema = z.object({
  reason: z.string().min(3).max(500),
});
export type RevokeLicenseInput = z.infer<typeof revokeLicenseSchema>;
