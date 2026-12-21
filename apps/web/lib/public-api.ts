/**
 * Browser-safe marketplace constants and URL helpers (§6.1 "Public Catalog").
 */
import type { PublicCatalogSort } from '@lessoncloud/types';

export const SORT_OPTIONS: readonly {
  readonly value: PublicCatalogSort;
  readonly label: string;
}[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'triangles-desc', label: 'Most detailed' },
  { value: 'size-desc', label: 'Largest file' },
  { value: 'name', label: 'Name A–Z' },
];

export interface BrowseParams {
  readonly category?: string | undefined;
  readonly search?: string | undefined;
  readonly tag?: string | undefined;
  readonly licenseType?: string | undefined;
  readonly sort?: PublicCatalogSort | undefined;
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
}

/** The content gateway. Served directly from Next.js object storage in unified mode. */
export function gatewayUrl(cid: string): string {
  return `/api/v1/content/${cid}`;
}

/** Renders are produced ahead of time by `scripts/render-thumbnails.mjs`, keyed by content address. */
export function thumbnailUrl(cid: string): string {
  return `/thumbnails/${cid}`;
}
