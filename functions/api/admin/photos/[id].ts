import { requireAdmin } from '../../../_lib/auth';
import {
  extractR2KeysFromPhoto,
  hydratePhotoUrls,
  jsonResponse,
  readR2Manifest,
  sanitizePatch,
  writeR2Manifest,
} from '../../../_lib/manifest';
import type { PagesContext } from '../../../_lib/types';

export async function onRequestPatch(
  context: PagesContext<{ id: string }>
): Promise<Response> {
  const authError = await requireAdmin(context);
  if (authError) return authError;

  if (!context.env.PHOTO_BUCKET) {
    return jsonResponse({ error: '尚未绑定 PHOTO_BUCKET R2 存储桶' }, 503);
  }

  const photoId = decodeURIComponent(context.params.id || '').trim();
  if (!photoId) {
    return jsonResponse({ error: '缺少照片 ID' }, 400);
  }

  let body: Record<string, unknown>;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: '无效的 JSON 请求' }, 400);
  }

  const patch = sanitizePatch(body);
  const manifest = await readR2Manifest(context.env);
  const idx = manifest.photos.findIndex((p) => p.id === photoId);

  if (idx >= 0) {
    const current = manifest.photos[idx];
    const updated = {
      ...current,
      ...patch,
    };
    if (patch.caption === '') delete updated.caption;
    if (patch.location === '') delete updated.location;
    if (patch.series === '') delete updated.series;
    if (patch.featured === false) delete updated.featured;
    if (patch.hidden === false) delete updated.hidden;

    manifest.photos[idx] = updated;
    await writeR2Manifest(context.env, manifest);
    return jsonResponse({ ok: true, photo: hydratePhotoUrls(updated, context.env) });
  }

  // Otherwise save metadata override for a statically bundled photo
  const prevOverride = manifest.overrides[photoId] || {};
  const nextOverride = {
    ...prevOverride,
    ...patch,
  };
  if (patch.hidden === false) delete nextOverride.hidden;
  if (patch.featured === false) delete nextOverride.featured;

  if (Object.keys(nextOverride).length === 0) {
    delete manifest.overrides[photoId];
  } else {
    manifest.overrides[photoId] = nextOverride;
  }
  await writeR2Manifest(context.env, manifest);

  return jsonResponse({ ok: true, override: nextOverride });
}

export async function onRequestDelete(
  context: PagesContext<{ id: string }>
): Promise<Response> {
  const authError = await requireAdmin(context);
  if (authError) return authError;

  if (!context.env.PHOTO_BUCKET) {
    return jsonResponse({ error: '尚未绑定 PHOTO_BUCKET R2 存储桶' }, 503);
  }

  const photoId = decodeURIComponent(context.params.id || '').trim();
  if (!photoId) {
    return jsonResponse({ error: '缺少照片 ID' }, 400);
  }

  const manifest = await readR2Manifest(context.env);
  const idx = manifest.photos.findIndex((p) => p.id === photoId);

  if (idx >= 0) {
    const [removed] = manifest.photos.splice(idx, 1);
    const keys = extractR2KeysFromPhoto(removed, context.env);
    if (keys.length > 0) {
      await context.env.PHOTO_BUCKET.delete(keys);
    }
    delete manifest.overrides[photoId];
    await writeR2Manifest(context.env, manifest);
    return jsonResponse({ ok: true, deletedId: photoId, deletedR2Keys: keys.length });
  }

  // Static photo: record in deletedIds so it disappears from public gallery
  if (!manifest.deletedIds.includes(photoId)) {
    manifest.deletedIds.push(photoId);
  }
  delete manifest.overrides[photoId];
  await writeR2Manifest(context.env, manifest);
  return jsonResponse({ ok: true, deletedId: photoId, deletedR2Keys: 0 });
}
