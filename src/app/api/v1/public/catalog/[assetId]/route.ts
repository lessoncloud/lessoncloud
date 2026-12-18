import { publicCatalogEntry } from '@/server/public-catalog';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: Promise<{ assetId: string }> }) {
  return publicCatalogEntry(request, (await context.params).assetId);
}
