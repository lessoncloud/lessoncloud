import type {
  PublicCatalogFacets,
  PublicCatalogItem,
  PublicCatalogPage,
} from '@/lib/types';
import type { BrowseParams } from '../lib/public-api';
import { internalApiJson } from './internal-api';

async function safe<T>(path: string): Promise<T | null> {
  try {
    return await internalApiJson<T>(path);
  } catch {
    return null;
  }
}

function queryString(params: BrowseParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const serialised = search.toString();
  return serialised.length > 0 ? `?${serialised}` : '';
}

export async function browseMarketplace(params: BrowseParams = {}): Promise<PublicCatalogPage> {
  const page = await safe<PublicCatalogPage>(`/public/catalog${queryString(params)}`);
  return page ?? { total: 0, limit: params.limit ?? 24, offset: params.offset ?? 0, items: [] };
}

export async function marketplaceFacets(): Promise<PublicCatalogFacets | null> {
  return safe<PublicCatalogFacets>('/public/facets');
}

export async function marketplaceItem(assetId: string): Promise<PublicCatalogItem | null> {
  const payload = await safe<{ item: PublicCatalogItem }>(`/public/catalog/${assetId}`);
  return payload?.item ?? null;
}
