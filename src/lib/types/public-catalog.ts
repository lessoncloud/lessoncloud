import { z } from 'zod';
import { PUBLIC_CATALOG_SORTS } from './dto/asset';

/** Shared by the legacy API and Next.js during the migration. */
export const publicCatalogQuerySchema = z.object({
  category: z.string().trim().max(60).optional(),
  search: z.string().trim().max(120).optional(),
  tag: z.string().trim().max(60).optional(),
  licenseType: z.string().trim().max(40).optional(),
  sort: z.enum(PUBLIC_CATALOG_SORTS).default('newest'),
  limit: z.coerce.number().int().min(1).max(60).default(24),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export const publicCatalogIdSchema = z.string().uuid('A catalog id is a UUID');
