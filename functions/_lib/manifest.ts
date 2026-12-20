import type { PhotoItem } from '../../src/types/photo';
import type { PagesEnv, PhotoOverridePatch, R2PhotoManifest } from './types';

export const MANIFEST_R2_KEY = 'manifest/photos.json';

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))];
}

export function hasHiddenTag(
  tags: readonly string[] | undefined,
  hiddenTagSet: ReadonlySet<string>
): boolean {
  if (hiddenTagSet.size === 0 || !tags || tags.length === 0) return false;
  return tags.some((t) => hiddenTagSet.has(t));
}

export function createEmptyManifest(): R2PhotoManifest {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    photos: [],
    overrides: {},
    deletedIds: [],
    hiddenTags: [],
  };
}

export function getKeyPrefix(env: PagesEnv): string {
  return (env.R2_KEY_PREFIX || 'photos').replace(/^\/+|\/+$/g, '') || 'photos';
}

export function getPublicUrlBase(env: PagesEnv): string {
  return (env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');
}

/**
 * Rewrite stored `/r2/...` URLs to custom R2_PUBLIC_URL if configured.
 * Stored manifest always keeps portable `/r2/<key>` paths so switching domains works instantly.
 */
export function resolveAssetUrl(url: string, env: PagesEnv): string {
  if (!url) return url;
  const publicBase = getPublicUrlBase(env);
  if (!publicBase) return url;
  if (url.startsWith('/r2/')) {
    return `${publicBase}/${url.slice(4)}`;
  }
  return url;
}

export function hydratePhotoUrls(photo: PhotoItem, env: PagesEnv): PhotoItem {
  if (!getPublicUrlBase(env)) return photo;
  return {
    ...photo,
    assets: {
      ...photo.assets,
      thumb: resolveAssetUrl(photo.assets.thumb, env),
      medium: resolveAssetUrl(photo.assets.medium, env),
      full: resolveAssetUrl(photo.assets.full, env),
    },
  };
}

export async function readR2Manifest(env: PagesEnv): Promise<R2PhotoManifest> {
  if (!env.PHOTO_BUCKET) {
    return createEmptyManifest();
  }
  const obj = await env.PHOTO_BUCKET.get(MANIFEST_R2_KEY);
  if (!obj) {
    return createEmptyManifest();
  }
  try {
    const parsed = await obj.json<Partial<R2PhotoManifest>>();
    return {
      version: 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      photos: Array.isArray(parsed.photos) ? parsed.photos : [],
      overrides:
        parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
      hiddenTags: normalizeTags(parsed.hiddenTags),
    };
  } catch {
    return createEmptyManifest();
  }
}

export async function writeR2Manifest(env: PagesEnv, manifest: R2PhotoManifest): Promise<void> {
  if (!env.PHOTO_BUCKET) {
    throw new Error('PHOTO_BUCKET R2 binding is not configured');
  }
  manifest.photos.sort(
    (a, b) => new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime()
  );
  manifest.updatedAt = new Date().toISOString();

  await env.PHOTO_BUCKET.put(MANIFEST_R2_KEY, JSON.stringify(manifest, null, 2), {
    httpMetadata: {
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'no-store',
    },
  });
}

export function parseYearMonthDay(dateStr: string): { year: number; month: number; day: number } {
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

export function sanitizePatch(input: Record<string, unknown>): PhotoOverridePatch {
  const patch: PhotoOverridePatch = {};

  if (typeof input.title === 'string') {
    const v = input.title.trim();
    if (v) patch.title = v;
  }
  if (typeof input.caption === 'string') {
    patch.caption = input.caption.trim();
  }
  if (typeof input.location === 'string') {
    patch.location = input.location.trim();
  }
  if (typeof input.series === 'string') {
    patch.series = input.series.trim();
  }
  if (Array.isArray(input.tags)) {
    patch.tags = normalizeTags(input.tags);
  }
  if (typeof input.featured === 'boolean') {
    patch.featured = input.featured;
  }
  if (typeof input.hidden === 'boolean') {
    patch.hidden = input.hidden;
  }
  if (typeof input.dateTaken === 'string' && input.dateTaken.trim()) {
    const cleanDate = input.dateTaken.trim();
    const { year, month, day } = parseYearMonthDay(cleanDate);
    patch.dateTaken = cleanDate;
    patch.year = year;
    patch.month = month;
    patch.day = day;
  }

  return patch;
}

export function extractR2KeysFromPhoto(photo: PhotoItem, env: PagesEnv): string[] {
  const keys = new Set<string>();
  const publicBase = getPublicUrlBase(env);

  for (const url of [photo.assets.thumb, photo.assets.medium, photo.assets.full]) {
    if (!url) continue;
    if (url.startsWith('/r2/')) {
      keys.add(url.slice(4));
    } else if (publicBase && url.startsWith(`${publicBase}/`)) {
      keys.add(url.slice(publicBase.length + 1));
    }
  }
  return [...keys];
}
