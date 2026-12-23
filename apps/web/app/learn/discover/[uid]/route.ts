import { MssClient, mssConfig } from '../../../../server/api/lib/mss';

export const dynamic = 'force-dynamic';
export async function GET(_request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(uid)) return new Response(null, { status: 404 });
  try {
    const config = mssConfig(process.env);
    if (!config) throw Error();
    const client = new MssClient(config);
    // Only resolve public catalog entries. Never accept an MSS model ID from the browser.
    const model = await client.getBySketchfab(uid);
    if (model.kind !== 'glb') throw Error();
    const [url, set] = await Promise.all([
      client.readUrl(model.id, 900),
      client.annotations(model.id).catch(() => null),
    ]);
    const pins =
      set?.annotations
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .map((p) => ({
          label: p.label,
          position: p.position,
          translations: Object.fromEntries(
            Object.entries(p.translations).map(([code, t]) => [
              code,
              { title: t.title, body: t.body },
            ]),
          ),
        })) ?? [];
    return Response.json(
      {
        url,
        title: model.displayName || '3D model',
        pins,
        source: set?.sourceLanguage || 'en',
        unavailable: !set,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch {
    return new Response(null, { status: 502 });
  }
}
