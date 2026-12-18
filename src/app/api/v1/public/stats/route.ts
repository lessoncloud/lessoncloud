import { publicFacets } from '@/server/public-catalog';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export function GET(request: Request) {
  return publicFacets(request, true);
}
