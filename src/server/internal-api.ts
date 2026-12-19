import { ApiRequestError } from '../lib/api';
import { handleApiRequest } from './api-runtime';

export async function internalApiResponse(
  path: string,
  options: {
    readonly headers?: HeadersInit;
    readonly method?: string;
    readonly signal?: AbortSignal;
  } = {},
): Promise<Response> {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const request = new Request(`http://localhost/api/v1${normalized}`, {
    method: options.method ?? 'GET',
    headers: options.headers,
    signal: options.signal,
  });
  return handleApiRequest(request);
}

export async function internalApiJson<T>(
  path: string,
  options: {
    readonly cookieHeader?: string;
    readonly signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers = new Headers({ accept: 'application/json' });
  if (options.cookieHeader) headers.set('cookie', options.cookieHeader);
  const response = await internalApiResponse(path, {
    headers,
    signal: options.signal,
  });
  const text = await response.text();
  let payload: unknown;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      throw new ApiRequestError(
        response.status,
        {},
        `The API returned invalid JSON (${response.status}) for ${path}`,
      );
    }
  }
  if (!response.ok) {
    const body = (payload ?? {}) as { code?: string; message?: string; details?: unknown };
    throw new ApiRequestError(
      response.status,
      body,
      `${response.status} ${response.statusText} for ${path}`,
    );
  }
  return payload as T;
}
