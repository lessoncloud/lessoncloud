import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiFetch, apiDownload, apiUploadLearningFile } from '../src/lib/api';

describe('apiFetch error responses', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('turns a plain-text upstream failure into a readable API error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('Internal Server Error', {
          status: 502,
          headers: { 'content-type': 'text/plain' },
        }),
      ),
    );

    await expect(apiFetch('/health')).rejects.toMatchObject({
      name: 'ApiRequestError',
      status: 502,
      message: 'The API returned a non-JSON error response (502) for /health',
    });
  });

  it('preserves structured API errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ code: 'NOT_FOUND', message: 'Missing' }, { status: 404 }),
        ),
    );

    await expect(apiFetch('/health')).rejects.toMatchObject({
      name: 'ApiRequestError',
      status: 404,
      message: 'Missing',
    });
  });
});

describe('binary model downloads', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('returns binary content without attempting JSON parsing', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(new Uint8Array([1, 2, 3]), {
            headers: { 'content-type': 'model/gltf-binary' },
          }),
        ),
    );
    expect(
      new Uint8Array(
        await (await apiDownload('/tools/sketchfab/models/id/download')).arrayBuffer(),
      ),
    ).toEqual(new Uint8Array([1, 2, 3]));
  });
  it('reports the API account-connection error consistently', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({
              code: 'SKETCHFAB_CONNECT_REQUIRED',
              message: 'Connect Sketchfab first',
            }),
            { status: 409, headers: { 'content-type': 'application/json' } },
          ),
        ),
    );
    await expect(apiDownload('/tools/sketchfab/models/id/download')).rejects.toMatchObject({
      status: 409,
      code: 'SKETCHFAB_CONNECT_REQUIRED',
      message: 'Connect Sketchfab first',
    });
  });
});

describe('learning file uploads', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('falls back to multipart upload when direct S3 upload is unavailable', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ directUpload: false }))
      .mockResolvedValueOnce(Response.json({ source: { id: 'src-1' } }, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const file = new Blob(['%PDF-1.4 sample educational text'], { type: 'application/pdf' });
    const result = await apiUploadLearningFile<{ source: { id: string } }>({
      intentPath: '/learning/sources/upload-intent',
      completePath: '/learning/sources/complete-upload',
      multipartPath: '/learning/sources/upload',
      file,
      fileName: 'notes.pdf',
      mime: 'application/pdf',
    });

    expect(result).toEqual({ source: { id: 'src-1' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/learning/sources/upload-intent');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/learning/sources/upload');
  });
});
