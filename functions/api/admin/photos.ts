import type { PhotoItem } from '../../../src/types/photo';
import { requireAdmin } from '../../_lib/auth';
import {
  getKeyPrefix,
  hydratePhotoUrls,
  jsonResponse,
  parseYearMonthDay,
  readR2Manifest,
  writeR2Manifest,
} from '../../_lib/manifest';
import type { PagesContext } from '../../_lib/types';

const MAX_RENDITION_BYTES = 15 * 1024 * 1024; // 15 MB safety ceiling per WebP rendition
const SAFE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,96}$/;

function slugifyId(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 72) || `photo-${Date.now().toString(36)}`
  );
}

function isFileLike(val: unknown): val is File {
  return (
    typeof val === 'object' &&
    val !== null &&
    typeof (val as File).arrayBuffer === 'function' &&
    typeof (val as File).size === 'number'
  );
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const authError = await requireAdmin(context);
  if (authError) return authError;

  if (!context.env.PHOTO_BUCKET) {
    return jsonResponse(
      { error: '尚未绑定 R2 存储桶，请在 Cloudflare Pages 设置中绑定 PHOTO_BUCKET。' },
      503
    );
  }

  let formData: FormData;
  try {
    formData = await context.request.formData();
  } catch {
    return jsonResponse({ error: '无效的表单上传请求' }, 400);
  }

  const metaRaw = formData.get('meta');
  const thumbFile = formData.get('thumb');
  const mediumFile = formData.get('medium');
  const fullFile = formData.get('full');

  if (typeof metaRaw !== 'string' || !isFileLike(thumbFile) || !isFileLike(mediumFile) || !isFileLike(fullFile)) {
    return jsonResponse(
      { error: '缺少必要字段（需要 meta 与 thumb/medium/full 三个压缩图像文件，无需上传原图）' },
      400
    );
  }

  for (const [label, file] of [
    ['thumb', thumbFile],
    ['medium', mediumFile],
    ['full', fullFile],
  ] as const) {
    if (file.size <= 0 || file.size > MAX_RENDITION_BYTES) {
      return jsonResponse({ error: `${label} 文件体积异常（上限 15MB）` }, 400);
    }
    const contentType = (file.type || 'image/webp').toLowerCase();
    if (!['image/webp', 'image/jpeg', 'image/png'].includes(contentType)) {
      return jsonResponse({ error: `不支持的图像格式：${contentType}` }, 400);
    }
  }

  let parsedMeta: Partial<PhotoItem>;
  try {
    parsedMeta = JSON.parse(metaRaw);
  } catch {
    return jsonResponse({ error: 'meta JSON 解析失败' }, 400);
  }

  const rawId = typeof parsedMeta.id === 'string' && SAFE_ID_PATTERN.test(parsedMeta.id)
    ? parsedMeta.id
    : `${slugifyId(parsedMeta.slug || parsedMeta.title || 'photo')}-${crypto
        .randomUUID()
        .slice(0, 6)}`;

  const prefix = getKeyPrefix(context.env);
  const extFromType = (file: File) =>
    file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';

  const thumbKey = `${prefix}/${rawId}-thumb.${extFromType(thumbFile)}`;
  const mediumKey = `${prefix}/${rawId}-medium.${extFromType(mediumFile)}`;
  const fullKey = `${prefix}/${rawId}-full.${extFromType(fullFile)}`;

  // Upload the 3 optimized WebP renditions to R2 (original raw file is intentionally NOT stored)
  await Promise.all([
    context.env.PHOTO_BUCKET.put(thumbKey, await thumbFile.arrayBuffer(), {
      httpMetadata: {
        contentType: thumbFile.type || 'image/webp',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    }),
    context.env.PHOTO_BUCKET.put(mediumKey, await mediumFile.arrayBuffer(), {
      httpMetadata: {
        contentType: mediumFile.type || 'image/webp',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    }),
    context.env.PHOTO_BUCKET.put(fullKey, await fullFile.arrayBuffer(), {
      httpMetadata: {
        contentType: fullFile.type || 'image/webp',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    }),
  ]);

  const dateTaken =
    typeof parsedMeta.dateTaken === 'string' && parsedMeta.dateTaken.trim()
      ? parsedMeta.dateTaken.trim()
      : new Date().toISOString().slice(0, 19);
  const { year, month, day } = parseYearMonthDay(dateTaken);

  const width = Math.max(1, Math.round(Number(parsedMeta.width) || 1600));
  const height = Math.max(1, Math.round(Number(parsedMeta.height) || 1067));
  const aspectRatio = Math.round((width / height) * 1000) / 1000;

  const title =
    typeof parsedMeta.title === 'string' && parsedMeta.title.trim()
      ? parsedMeta.title.trim()
      : rawId;
  const caption =
    typeof parsedMeta.caption === 'string' && parsedMeta.caption.trim()
      ? parsedMeta.caption.trim()
      : undefined;
  const location =
    typeof parsedMeta.location === 'string' && parsedMeta.location.trim()
      ? parsedMeta.location.trim()
      : undefined;
  const series =
    typeof parsedMeta.series === 'string' && parsedMeta.series.trim()
      ? parsedMeta.series.trim()
      : undefined;
  const tags = Array.isArray(parsedMeta.tags)
    ? [...new Set(parsedMeta.tags.map((t) => String(t).trim()).filter(Boolean))]
    : [];

  const lqip =
    typeof parsedMeta.assets?.lqip === 'string' && parsedMeta.assets.lqip.startsWith('data:image/')
      ? parsedMeta.assets.lqip
      : '';

  const photoItem: PhotoItem = {
    id: rawId,
    slug: slugifyId(parsedMeta.slug || title || rawId),
    sourcePath: `r2/${rawId}`,
    title,
    ...(caption ? { caption } : {}),
    ...(location ? { location } : {}),
    ...(series ? { series } : {}),
    tags,
    ...(parsedMeta.featured ? { featured: true } : {}),
    dateTaken,
    year,
    month,
    day,
    width,
    height,
    aspectRatio,
    fileSizeBytes: thumbFile.size + mediumFile.size + fullFile.size,
    format:
      typeof parsedMeta.format === 'string' && parsedMeta.format.trim()
        ? parsedMeta.format.trim().toUpperCase()
        : 'WEBP',
    palette: Array.isArray(parsedMeta.palette)
      ? parsedMeta.palette.slice(0, 6).map(String)
      : [],
    histogram: Array.isArray(parsedMeta.histogram)
      ? parsedMeta.histogram.slice(0, 64).map((n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0))))
      : [],
    exif: parsedMeta.exif && typeof parsedMeta.exif === 'object' ? parsedMeta.exif : {},
    assets: {
      thumb: `/r2/${thumbKey}`,
      medium: `/r2/${mediumKey}`,
      full: `/r2/${fullKey}`,
      lqip,
    },
  };

  const manifest = await readR2Manifest(context.env);
  const existingIdx = manifest.photos.findIndex((p) => p.id === photoItem.id);
  if (existingIdx >= 0) {
    manifest.photos[existingIdx] = photoItem;
  } else {
    manifest.photos.push(photoItem);
  }
  manifest.deletedIds = manifest.deletedIds.filter((id) => id !== photoItem.id);
  delete manifest.overrides[photoItem.id];

  await writeR2Manifest(context.env, manifest);

  return jsonResponse({
    ok: true,
    photo: hydratePhotoUrls(photoItem, context.env),
    storedBytes: thumbFile.size + mediumFile.size + fullFile.size,
  });
}
