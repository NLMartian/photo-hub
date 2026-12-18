import { isAuthenticated } from '../_lib/auth';
import { hydratePhotoUrls, jsonResponse, readR2Manifest } from '../_lib/manifest';
import type { PagesContext } from '../_lib/types';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  if (!context.env.PHOTO_BUCKET) {
    return jsonResponse({
      enabled: false,
      updatedAt: null,
      includeHidden: false,
      photos: [],
      overrides: {},
      deletedIds: [],
    });
  }

  const [manifest, authed] = await Promise.all([
    readR2Manifest(context.env),
    isAuthenticated(context.request, context.env),
  ]);

  if (authed) {
    return jsonResponse({
      enabled: true,
      updatedAt: manifest.updatedAt,
      includeHidden: true,
      photos: manifest.photos.map((p) => hydratePhotoUrls(p, context.env)),
      overrides: manifest.overrides,
      deletedIds: manifest.deletedIds,
    });
  }

  // Public visitors: never expose hidden R2 photos; hide hidden static photos via deletedIds
  const publicPhotos = manifest.photos
    .filter((p) => !p.hidden)
    .map((p) => hydratePhotoUrls(p, context.env));

  const publicOverrides: typeof manifest.overrides = {};
  const hiddenStaticIds: string[] = [];

  for (const [id, patch] of Object.entries(manifest.overrides)) {
    if (patch?.hidden) {
      hiddenStaticIds.push(id);
    } else {
      publicOverrides[id] = patch;
    }
  }

  return jsonResponse({
    enabled: true,
    updatedAt: manifest.updatedAt,
    includeHidden: false,
    photos: publicPhotos,
    overrides: publicOverrides,
    deletedIds: [...new Set([...manifest.deletedIds, ...hiddenStaticIds])],
  });
}
