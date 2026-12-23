import { MssClient, mssConfig } from '../../../../../server/api/lib/mss';

export async function GET(_request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(uid)) return new Response(null, { status: 404 });
  try {
    const config = mssConfig(process.env);
    if (!config) throw Error();
    const client = new MssClient(config);
    const thumbnail = await client.getBySketchfab(uid, 'thumbnail');
    if (thumbnail.kind !== 'thumbnail') throw Error();
    return new Response(null, {
      status: 302,
      headers: {
        Location: await client.readUrl(thumbnail.id, 900),
        'Cache-Control': 'private, max-age=600',
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
