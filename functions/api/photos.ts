import { hydratePhotoUrls, jsonResponse, readR2Manifest } from '../_lib/manifest';
import type { PagesContext } from '../_lib/types';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  if (!context.env.PHOTO_BUCKET) {
    return jsonResponse({
      enabled: false,
      updatedAt: null,
      photos: [],
      overrides: {},
      deletedIds: [],
    });
  }

  const manifest = await readR2Manifest(context.env);
  return jsonResponse({
    enabled: true,
    updatedAt: manifest.updatedAt,
    photos: manifest.photos.map((p) => hydratePhotoUrls(p, context.env)),
    overrides: manifest.overrides,
    deletedIds: manifest.deletedIds,
  });
}
