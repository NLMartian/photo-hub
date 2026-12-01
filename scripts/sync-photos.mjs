#!/usr/bin/env node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import sharp from 'sharp';
import exifr from 'exifr';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

const execFileAsync = promisify(execFile);

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PHOTOS_DIR = path.join(ROOT_DIR, 'photos');
const CAPTIONS_PATH = path.join(PHOTOS_DIR, 'captions.json');
const PUBLIC_MEDIA_DIR = path.join(ROOT_DIR, 'public', 'media');
const MANIFEST_PATH = path.join(ROOT_DIR, 'src', 'data', 'photos.json');
const CACHE_PATH = path.join(ROOT_DIR, '.photo-cache.json');

const SUPPORTED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.tif',
  '.tiff',
  '.avif',
  '.heic',
  '.heif',
]);

const RENDITIONS = [
  { key: 'thumb', maxEdge: 800, quality: 82 },
  { key: 'medium', maxEdge: 1600, quality: 86 },
  { key: 'full', maxEdge: 2600, quality: 90 },
];

const args = new Set(process.argv.slice(2));
const FLAG_R2 = args.has('--r2');
const FLAG_FORCE = args.has('--force');
const FLAG_IF_MISSING = args.has('--if-missing');
const FLAG_WATCH = args.has('--watch');
const FLAG_SCAFFOLD_CAPTIONS = args.has('--scaffold-captions');

const STORAGE_MODE =
  FLAG_R2 || (process.env.STORAGE_MODE || '').toLowerCase() === 'r2' ? 'r2' : 'local';

function createR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  const publicUrl = (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, '');
  const keyPrefix = (process.env.R2_KEY_PREFIX || 'photos').replace(/^\/+|\/+$/g, '');

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
    throw new Error(
      '缺少 Cloudflare R2 环境变量。请参考 .env.example 配置 R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL。'
    );
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  return { client, bucket, publicUrl, keyPrefix };
}

async function fileExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonSafe(targetPath, fallback) {
  try {
    const raw = await fs.readFile(targetPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function walkPhotos(dir, baseDir = dir) {
  if (!(await fileExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walkPhotos(fullPath, baseDir)));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
        results.push({ fullPath, rel });
      }
    }
  }
  return results.sort((a, b) => a.rel.localeCompare(b.rel));
}

function slugify(relPath) {
  const withoutExt = relPath.replace(/\.[^.]+$/, '');
  return withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'photo';
}

function humanizeFilename(relPath) {
  const base = path.basename(relPath, path.extname(relPath));
  return base
    .replace(/^\d{4}[-_]\d{2}[-_]\d{2}[-_]?/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase()) || base;
}

function normalizeCameraName(make, model) {
  const rawMake = (make || '').trim();
  const rawModel = (model || '').trim();
  if (!rawMake && !rawModel) return undefined;

  const modelMap = {
    'ILCE-7M4': 'α7 IV',
    'ILCE-7M3': 'α7 III',
    'ILCE-7RM5': 'α7R V',
    'ILCE-7CR': 'α7CR',
    'ILCE-7C': 'α7C',
    'ILCE-7CM2': 'α7C II',
    'ILCE-1': 'α1',
  };

  let cleanMake = rawMake
    .replace(/CORPORATION|CAMERA AG|IMAGING COMPANY, LTD\.|INC\.|CO\., LTD\./gi, '')
    .trim();

  if (cleanMake) {
    const upperMake = cleanMake.toUpperCase();
    const acronymMakes = new Set(['OPPO', 'DJI', 'OM', 'LG', 'ZTE']);
    if (acronymMakes.has(upperMake)) {
      cleanMake = upperMake;
    } else {
      cleanMake = cleanMake
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }

  let cleanModel = rawModel;
  for (const [code, label] of Object.entries(modelMap)) {
    if (cleanModel.toUpperCase() === code) {
      cleanModel = label;
    }
  }

  if (!cleanModel) return cleanMake;
  if (!cleanMake) return cleanModel;

  if (cleanModel.toLowerCase().startsWith(cleanMake.toLowerCase())) {
    const rest = cleanModel.slice(cleanMake.length).trim();
    return rest ? `${cleanMake} ${rest}` : cleanMake;
  }

  return `${cleanMake} ${cleanModel}`;
}

function formatExposureTime(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return undefined;
  }
  if (seconds >= 1) {
    const rounded = Math.round(seconds * 10) / 10;
    return `${rounded}s`;
  }
  const denom = Math.round(1 / seconds);
  if (denom <= 1) return `${Math.round(seconds * 10) / 10}s`;
  return `1/${denom}s`;
}

function formatExposureBias(ev) {
  if (typeof ev !== 'number' || !Number.isFinite(ev)) return undefined;
  const rounded = Math.round(ev * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0 EV';
  return `${rounded > 0 ? '+' : ''}${rounded} EV`;
}

function parseDateFromFilename(relPath) {
  const match = relPath.match(/(20\d{2})[-_.](\d{2})[-_.](\d{2})/);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(`${y}-${m}-${d}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatWallClockDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    const now = new Date();
    return formatWallClockDate(now);
  }
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}`;
}

function parseYearMonthDay(dateStr) {
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  }
  const d = new Date(dateStr);
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

async function computeHistogramAndPalette(inputBuffer) {
  // 1. Luminance histogram (32 bins)
  const gray = await sharp(inputBuffer)
    .rotate()
    .resize(160, 160, { fit: 'inside', withoutEnlargement: true })
    .grayscale()
    .raw()
    .toBuffer();

  const bins = new Array(32).fill(0);
  for (let i = 0; i < gray.length; i++) {
    const bin = Math.min(31, Math.floor((gray[i] / 256) * 32));
    bins[bin]++;
  }
  const maxBin = Math.max(...bins, 1);
  const histogram = bins.map((count) => Math.round((count / maxBin) * 100));

  // 2. Curated 4-swatch pigment palette (quantized buckets sorted by luminance + prominence)
  const { data } = await sharp(inputBuffer)
    .rotate()
    .resize(48, 48, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const buckets = new Map();
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const qr = Math.floor(r / 32);
    const qg = Math.floor(g / 32);
    const qb = Math.floor(b / 32);
    const key = `${qr}-${qg}-${qb}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count++;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  const ranked = [...buckets.values()]
    .map((b) => {
      const r = b.r / b.count;
      const g = b.g / b.count;
      const bl = b.b / b.count;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      return { r, g, b: bl, lum, count: b.count };
    })
    .sort((a, b) => b.count - a.count);

  const selected = [];
  for (const candidate of ranked) {
    if (selected.length >= 4) break;
    const isDistinct = selected.every((s) => {
      const dist = Math.hypot(s.r - candidate.r, s.g - candidate.g, s.b - candidate.b);
      return dist > 38;
    });
    if (isDistinct) selected.push(candidate);
  }

  while (selected.length < 4 && ranked.length > selected.length) {
    const fallback = ranked[selected.length];
    if (fallback && !selected.includes(fallback)) selected.push(fallback);
    else break;
  }

  const palette = selected
    .sort((a, b) => a.lum - b.lum)
    .map((c) => rgbToHex(c.r, c.g, c.b));

  return { histogram, palette };
}

async function extractExif(buffer, relPath, fileStat) {
  let raw = {};
  try {
    raw =
      (await exifr.parse(buffer, {
        tiff: true,
        exif: true,
        gps: true,
        iptc: true,
        xmp: true,
        mergeOutput: true,
        translateValues: true,
        reviveValues: true,
      })) || {};
  } catch {
    raw = {};
  }

  const dateCandidate =
    raw.DateTimeOriginal instanceof Date
      ? raw.DateTimeOriginal
      : raw.CreateDate instanceof Date
        ? raw.CreateDate
        : raw.ModifyDate instanceof Date
          ? raw.ModifyDate
          : parseDateFromFilename(relPath) || fileStat.mtime;

  const exposureTime = typeof raw.ExposureTime === 'number' ? raw.ExposureTime : undefined;
  const fNumber =
    typeof raw.FNumber === 'number' ? Math.round(raw.FNumber * 10) / 10 : undefined;
  const focalLength =
    typeof raw.FocalLength === 'number' ? Math.round(raw.FocalLength * 10) / 10 : undefined;
  const focalLength35mm =
    typeof raw.FocalLengthIn35mmFormat === 'number'
      ? Math.round(raw.FocalLengthIn35mmFormat)
      : undefined;
  const iso =
    typeof raw.ISO === 'number'
      ? Math.round(raw.ISO)
      : Array.isArray(raw.ISO) && typeof raw.ISO[0] === 'number'
        ? Math.round(raw.ISO[0])
        : undefined;
  const exposureBias =
    typeof raw.ExposureCompensation === 'number'
      ? Math.round(raw.ExposureCompensation * 100) / 100
      : undefined;

  const hasGps =
    typeof raw.latitude === 'number' &&
    typeof raw.longitude === 'number' &&
    Number.isFinite(raw.latitude) &&
    Number.isFinite(raw.longitude);

  const gps = hasGps
    ? {
        latitude: Math.round(raw.latitude * 100000) / 100000,
        longitude: Math.round(raw.longitude * 100000) / 100000,
        ...(typeof raw.GPSAltitude === 'number'
          ? { altitude: Math.round(raw.GPSAltitude) }
          : {}),
      }
    : undefined;

  const exif = {
    make: raw.Make ? String(raw.Make).trim() : undefined,
    model: raw.Model ? String(raw.Model).trim() : undefined,
    camera: normalizeCameraName(raw.Make, raw.Model),
    lens: raw.LensModel ? String(raw.LensModel).trim() : undefined,
    focalLength,
    focalLength35mm,
    fNumber,
    exposureTime,
    exposureTimeFormatted: formatExposureTime(exposureTime),
    iso,
    exposureBias,
    exposureBiasFormatted: formatExposureBias(exposureBias),
    exposureProgram: raw.ExposureProgram ? String(raw.ExposureProgram) : undefined,
    meteringMode: raw.MeteringMode ? String(raw.MeteringMode) : undefined,
    whiteBalance: raw.WhiteBalance ? String(raw.WhiteBalance) : undefined,
    flash: raw.Flash ? String(raw.Flash) : undefined,
    colorSpace:
      raw.ColorSpace === 1 || String(raw.ColorSpace).toLowerCase() === 'srgb'
        ? 'sRGB'
        : raw.ColorSpace
          ? String(raw.ColorSpace)
          : 'sRGB',
    software: raw.Software ? String(raw.Software).trim() : undefined,
    artist: raw.Artist ? String(raw.Artist).trim() : undefined,
    copyright: raw.Copyright ? String(raw.Copyright).trim() : undefined,
    gps,
  };

  // Clean undefined keys
  for (const key of Object.keys(exif)) {
    if (exif[key] === undefined) delete exif[key];
  }

  return { exif, dateTaken: dateCandidate };
}

async function uploadToR2IfMissing(r2, key, buffer) {
  try {
    await r2.client.send(
      new HeadObjectCommand({
        Bucket: r2.bucket,
        Key: key,
      })
    );
    return false; // Already exists
  } catch {
    await r2.client.send(
      new PutObjectCommand({
        Bucket: r2.bucket,
        Key: key,
        Body: buffer,
        ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable',
      })
    );
    return true;
  }
}

function isHeifBuffer(buffer, relPath) {
  const ext = path.extname(relPath).toLowerCase();
  if (ext === '.heic' || ext === '.heif') return true;
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12).toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) {
      return true;
    }
  }
  return false;
}

async function decodeHeifToJpegBuffer(fullPath, rel) {
  const tmpFile = path.join(
    os.tmpdir(),
    `photo-hub-${crypto.randomBytes(6).toString('hex')}.jpg`
  );
  try {
    if (process.platform === 'darwin') {
      await execFileAsync('/usr/bin/sips', [
        '-s',
        'format',
        'jpeg',
        '-s',
        'formatOptions',
        '98',
        fullPath,
        '--out',
        tmpFile,
      ]);
      return await fs.readFile(tmpFile);
    }

    // Fallback for Linux/Windows if libheif or ImageMagick is installed
    try {
      await execFileAsync('heif-convert', ['-q', '98', fullPath, tmpFile]);
      return await fs.readFile(tmpFile);
    } catch {
      await execFileAsync('magick', [fullPath, '-quality', '98', tmpFile]);
      return await fs.readFile(tmpFile);
    }
  } catch (err) {
    throw new Error(
      `无法解码 HEIC/HEIF 文件 "${rel}"：sharp 内置解码器不含 HEVC 插件，且系统解码回退失败 (${err.message})。`
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

async function runSync() {
  if (FLAG_IF_MISSING && (await fileExists(MANIFEST_PATH))) {
    const existing = await readJsonSafe(MANIFEST_PATH, null);
    if (existing && Array.isArray(existing.photos) && existing.photos.length > 0) {
      console.log(
        `[photo-hub] 检测到已有 ${existing.photos.length} 张照片索引 (${existing.storageMode})，跳过构建期重复同步。`
      );
      return;
    }
  }

  const startTime = Date.now();
  const r2 = STORAGE_MODE === 'r2' ? createR2Client() : null;

  await fs.mkdir(path.dirname(MANIFEST_PATH), { recursive: true });
  if (STORAGE_MODE === 'local') {
    await fs.mkdir(PUBLIC_MEDIA_DIR, { recursive: true });
  }

  const photoFiles = await walkPhotos(PHOTOS_DIR);
  const captions = await readJsonSafe(CAPTIONS_PATH, {});
  const cache = FLAG_FORCE ? {} : await readJsonSafe(CACHE_PATH, {});
  const nextCache = {};
  const expectedLocalFiles = new Set();

  let processedCount = 0;
  let cachedCount = 0;
  let uploadedCount = 0;
  let completedCount = 0;

  const items = new Array(photoFiles.length);
  const CONCURRENCY = 4;
  let cursor = 0;

  async function processSingle(index) {
    const { fullPath, rel } = photoFiles[index];
    try {
      const fileBuffer = await fs.readFile(fullPath);
      const fileStat = await fs.stat(fullPath);
      const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex').slice(0, 12);
      const baseId = `${slugify(rel)}-${hash.slice(0, 6)}`;
      const cacheKey = `${rel}::${STORAGE_MODE}`;
      const cached = cache[cacheKey];

      let coreData = null;

      if (cached && cached.hash === hash) {
        let assetsValid = true;
        if (STORAGE_MODE === 'local') {
          for (const r of RENDITIONS) {
            const filename = `${baseId}-${r.key}.webp`;
            expectedLocalFiles.add(filename);
            if (!(await fileExists(path.join(PUBLIC_MEDIA_DIR, filename)))) {
              assetsValid = false;
              break;
            }
          }
        }
        if (assetsValid) {
          coreData = cached.data;
          cachedCount++;
        }
      }

      if (!coreData) {
        const heifSource = isHeifBuffer(fileBuffer, rel);
        let decodeBuffer = heifSource
          ? await decodeHeifToJpegBuffer(fullPath, rel)
          : fileBuffer;

        let meta;
        try {
          meta = await sharp(decodeBuffer).metadata();
        } catch (err) {
          if (!heifSource && /heif|hevc/i.test(String(err.message))) {
            decodeBuffer = await decodeHeifToJpegBuffer(fullPath, rel);
            meta = await sharp(decodeBuffer).metadata();
          } else {
            throw err;
          }
        }

        // sharp.metadata() reports raw unrotated sensor dimensions; swap when EXIF orientation rotates 90°/270°
        const isQuarterTurn = typeof meta.orientation === 'number' && meta.orientation >= 5 && meta.orientation <= 8;
        const rawW = meta.width || 1600;
        const rawH = meta.height || 1067;
        const width = isQuarterTurn ? rawH : rawW;
        const height = isQuarterTurn ? rawW : rawH;

        const [{ exif, dateTaken }, { histogram, palette }] = await Promise.all([
          extractExif(fileBuffer, rel, fileStat),
          computeHistogramAndPalette(decodeBuffer),
        ]);

        // Generate tiny blur-up LQIP
        const lqipBuffer = await sharp(decodeBuffer)
          .rotate()
          .resize(24, 24, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 45 })
          .toBuffer();
        const lqip = `data:image/webp;base64,${lqipBuffer.toString('base64')}`;

        const assets = { thumb: '', medium: '', full: '', lqip };

        for (const r of RENDITIONS) {
          const filename = `${baseId}-${r.key}.webp`;
          const webpBuffer = await sharp(decodeBuffer)
            .rotate()
            .resize(r.maxEdge, r.maxEdge, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: r.quality, effort: 4 })
            .toBuffer();

          if (STORAGE_MODE === 'r2' && r2) {
            const objectKey = `${r2.keyPrefix}/${filename}`;
            const didUpload = await uploadToR2IfMissing(r2, objectKey, webpBuffer);
            if (didUpload) uploadedCount++;
            assets[r.key] = `${r2.publicUrl}/${objectKey}`;
          } else {
            expectedLocalFiles.add(filename);
            await fs.writeFile(path.join(PUBLIC_MEDIA_DIR, filename), webpBuffer);
            assets[r.key] = `/media/${filename}`;
          }
        }

        const sourceFormat = heifSource
          ? 'HEIC'
          : (meta.format || path.extname(rel).slice(1)).toUpperCase();

        coreData = {
          id: baseId,
          slug: slugify(rel),
          sourcePath: rel,
          defaultTitle: humanizeFilename(rel),
          dateTaken: formatWallClockDate(dateTaken),
          width,
          height,
          aspectRatio: Math.round((width / height) * 1000) / 1000,
          fileSizeBytes: fileStat.size,
          format: sourceFormat,
          palette,
          histogram,
          exif,
          assets,
        };
        processedCount++;
      }

      nextCache[cacheKey] = { hash, data: coreData };

      // Merge user editorial overrides from photos/captions.json (fast, never invalidates image cache)
      const override = captions[rel] || captions[path.basename(rel)] || {};
      const finalDateStr = override.dateTaken
        ? String(override.dateTaken).includes('T')
          ? String(override.dateTaken)
          : formatWallClockDate(new Date(override.dateTaken))
        : coreData.dateTaken;
      const { year, month, day } = parseYearMonthDay(finalDateStr);

      const folderSegment = rel.includes('/') ? rel.split('/')[0] : undefined;
      const series = override.series ?? folderSegment;

      const mergedExif = {
        ...coreData.exif,
        ...(override.exif || {}),
      };

      items[index] = {
        id: coreData.id,
        slug: coreData.slug,
        sourcePath: coreData.sourcePath,
        title: override.title || coreData.defaultTitle,
        ...(override.caption ? { caption: override.caption } : {}),
        ...(override.location ? { location: override.location } : {}),
        ...(series ? { series } : {}),
        tags: Array.isArray(override.tags) ? override.tags : [],
        ...(override.featured ? { featured: true } : {}),
        dateTaken: finalDateStr,
        year,
        month,
        day,
        width: coreData.width,
        height: coreData.height,
        aspectRatio: coreData.aspectRatio,
        fileSizeBytes: coreData.fileSizeBytes,
        format: coreData.format,
        palette: coreData.palette,
        histogram: coreData.histogram,
        exif: mergedExif,
        assets: coreData.assets,
      };

      completedCount++;
      if (photoFiles.length >= 20 && (completedCount % 20 === 0 || completedCount === photoFiles.length)) {
        console.log(`[photo-hub] 进度 ${completedCount}/${photoFiles.length} ...`);
      }
    } catch (err) {
      throw new Error(`处理照片 "${rel}" 失败: ${err.message}`);
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, photoFiles.length) }, async () => {
    while (cursor < photoFiles.length) {
      const idx = cursor++;
      await processSingle(idx);
    }
  });
  await Promise.all(workers);

  // Sort chronologically: newest first
  items.sort((a, b) => new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime());

  // Clean orphaned local renditions
  if (STORAGE_MODE === 'local' && (await fileExists(PUBLIC_MEDIA_DIR))) {
    const existingFiles = await fs.readdir(PUBLIC_MEDIA_DIR);
    for (const file of existingFiles) {
      if (file.endsWith('.webp') && !expectedLocalFiles.has(file)) {
        await fs.unlink(path.join(PUBLIC_MEDIA_DIR, file));
      }
    }
  }

  // Optionally scaffold captions.json entries for newly added photos
  if (FLAG_SCAFFOLD_CAPTIONS) {
    let added = 0;
    const updatedCaptions = { ...captions };
    for (const item of items) {
      if (!updatedCaptions[item.sourcePath]) {
        updatedCaptions[item.sourcePath] = {
          title: item.title,
          caption: '',
          location: '',
          tags: [],
        };
        added++;
      }
    }
    if (added > 0) {
      await fs.writeFile(CAPTIONS_PATH, JSON.stringify(updatedCaptions, null, 2) + '\n', 'utf8');
      console.log(`[photo-hub] 已在 photos/captions.json 自动补充 ${added} 条文案模板。`);
    }
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    storageMode: STORAGE_MODE,
    total: items.length,
    photos: items,
  };

  await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  await fs.writeFile(CACHE_PATH, JSON.stringify(nextCache, null, 2) + '\n', 'utf8');

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log(
    `[photo-hub] 同步完成 (${STORAGE_MODE.toUpperCase()}) · 共 ${items.length} 张 · 新处理 ${processedCount} · 缓存复用 ${cachedCount}` +
      (STORAGE_MODE === 'r2' ? ` · 新上传 R2 ${uploadedCount} 个文件` : '') +
      ` · 耗时 ${elapsed}s`
  );
}

async function main() {
  await runSync();

  if (FLAG_WATCH) {
    const { default: chokidar } = await import('chokidar');
    console.log('[photo-hub] 正在监听 photos/ 目录变化，放入新照片或修改 captions.json 将自动同步...');
    let timer = null;
    const trigger = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        runSync().catch((err) => console.error('[photo-hub] 同步出错:', err.message));
      }, 350);
    };

    chokidar
      .watch(PHOTOS_DIR, { ignoreInitial: true, ignored: /(^|[/\\])\../ })
      .on('add', trigger)
      .on('change', trigger)
      .on('unlink', trigger);
  }
}

main().catch((err) => {
  console.error('[photo-hub] Error:', err);
  process.exit(1);
});
