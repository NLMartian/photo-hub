import { getKeyPrefix } from '../_lib/manifest';
import type { PagesContext } from '../_lib/types';

function resolveValidatedKey(
  context: PagesContext<{ path?: string | string[] }>
): { key: string } | Response {
  if (!context.env.PHOTO_BUCKET) {
    return new Response('R2 bucket not configured', { status: 404 });
  }

  const rawParam = context.params.path;
  const key = Array.isArray(rawParam) ? rawParam.join('/') : String(rawParam || '');
  const allowedPrefix = `${getKeyPrefix(context.env)}/`;

  // Security guard: only serve image assets under the configured photos prefix
  if (!key || key.includes('..') || !key.startsWith(allowedPrefix)) {
    return new Response('Forbidden', { status: 403 });
  }

  return { key };
}

export async function onRequestHead(
  context: PagesContext<{ path?: string | string[] }>
): Promise<Response> {
  const resolved = resolveValidatedKey(context);
  if (resolved instanceof Response) return resolved;

  const object = await context.env.PHOTO_BUCKET!.head(resolved.key);
  if (!object) {
    return new Response(null, { status: 404 });
  }

  const etag = object.httpEtag || `"${object.etag}"`;
  const headers = new Headers();
  headers.set('Content-Type', object.httpMetadata?.contentType || 'image/webp');
  headers.set('Content-Length', String(object.size));
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('ETag', etag);
  return new Response(null, { status: 200, headers });
}

export async function onRequestGet(
  context: PagesContext<{ path?: string | string[] }>
): Promise<Response> {
  const resolved = resolveValidatedKey(context);
  if (resolved instanceof Response) return resolved;

  const object = await context.env.PHOTO_BUCKET!.get(resolved.key);
  if (!object || !object.body) {
    return new Response('Not Found', { status: 404 });
  }

  const etag = object.httpEtag || `"${object.etag}"`;
  const ifNoneMatch = context.request.headers.get('If-None-Match');
  if (ifNoneMatch && ifNoneMatch === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  }

  const headers = new Headers();
  headers.set('Content-Type', object.httpMetadata?.contentType || 'image/webp');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('ETag', etag);

  return new Response(object.body, {
    status: 200,
    headers,
  });
}
