import exifr from 'exifr';
import type { PhotoExif } from '../types/photo';

export interface ProcessedPhotoPayload {
  id: string;
  slug: string;
  defaultTitle: string;
  dateTaken: string;
  width: number;
  height: number;
  aspectRatio: number;
  originalBytes: number;
  totalCompressedBytes: number;
  format: string;
  palette: string[];
  histogram: number[];
  exif: PhotoExif;
  lqip: string;
  previewUrl: string;
  renditions: {
    thumb: Blob;
    medium: Blob;
    full: Blob;
  };
}

function slugifyName(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  return (
    withoutExt
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'photo'
  );
}

function humanizeFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  return (
    withoutExt
      .replace(/^\d{4}[-_]\d{2}[-_]\d{2}[-_]?/, '')
      .replace(/[-_]+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase()) || withoutExt
  );
}

function normalizeCameraName(make?: string, model?: string): string | undefined {
  const rawMake = (make || '').trim();
  const rawModel = (model || '').trim();
  if (!rawMake && !rawModel) return undefined;

  const modelMap: Record<string, string> = {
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
    cleanMake = acronymMakes.has(upperMake)
      ? upperMake
      : cleanMake.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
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

function formatExposureTime(seconds?: number): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  if (seconds >= 1) return `${Math.round(seconds * 10) / 10}s`;
  const denom = Math.round(1 / seconds);
  if (denom <= 1) return `${Math.round(seconds * 10) / 10}s`;
  return `1/${denom}s`;
}

function formatExposureBias(ev?: number): string | undefined {
  if (typeof ev !== 'number' || !Number.isFinite(ev)) return undefined;
  const rounded = Math.round(ev * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0 EV';
  return `${rounded > 0 ? '+' : ''}${rounded} EV`;
}

function parseDateFromFilename(filename: string): Date | null {
  const match = filename.match(/(20\d{2})[-_.](\d{2})[-_.](\d{2})/);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatWallClockDate(date: Date): string {
  const valid = !Number.isNaN(date.getTime()) ? date : new Date();
  const yyyy = valid.getFullYear();
  const mm = String(valid.getMonth() + 1).padStart(2, '0');
  const dd = String(valid.getDate()).padStart(2, '0');
  const hh = String(valid.getHours()).padStart(2, '0');
  const min = String(valid.getMinutes()).padStart(2, '0');
  const ss = String(valid.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}`;
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

async function hashFileShort(file: File): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    const bytes = new Uint8Array(digest);
    return Array.from(bytes.slice(0, 4))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 6);
  }
  return Math.random().toString(36).slice(2, 8);
}

async function extractBrowserExif(file: File): Promise<{ exif: PhotoExif; dateTaken: string }> {
  let raw: Record<string, unknown> = {};
  try {
    raw =
      ((await exifr.parse(file, {
        tiff: true,
        exif: true,
        gps: true,
        iptc: true,
        xmp: true,
        mergeOutput: true,
        translateValues: true,
        reviveValues: true,
      })) as Record<string, unknown>) || {};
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
          : parseDateFromFilename(file.name) || new Date(file.lastModified || Date.now());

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
        latitude: Math.round((raw.latitude as number) * 100000) / 100000,
        longitude: Math.round((raw.longitude as number) * 100000) / 100000,
        ...(typeof raw.GPSAltitude === 'number'
          ? { altitude: Math.round(raw.GPSAltitude) }
          : {}),
      }
    : undefined;

  const make = raw.Make ? String(raw.Make).trim() : undefined;
  const model = raw.Model ? String(raw.Model).trim() : undefined;

  const exif: PhotoExif = {
    ...(make ? { make } : {}),
    ...(model ? { model } : {}),
    ...(normalizeCameraName(make, model) ? { camera: normalizeCameraName(make, model) } : {}),
    ...(raw.LensModel ? { lens: String(raw.LensModel).trim() } : {}),
    ...(focalLength !== undefined ? { focalLength } : {}),
    ...(focalLength35mm !== undefined ? { focalLength35mm } : {}),
    ...(fNumber !== undefined ? { fNumber } : {}),
    ...(exposureTime !== undefined ? { exposureTime } : {}),
    ...(formatExposureTime(exposureTime)
      ? { exposureTimeFormatted: formatExposureTime(exposureTime) }
      : {}),
    ...(iso !== undefined ? { iso } : {}),
    ...(exposureBias !== undefined ? { exposureBias } : {}),
    ...(formatExposureBias(exposureBias)
      ? { exposureBiasFormatted: formatExposureBias(exposureBias) }
      : {}),
    ...(raw.ExposureProgram ? { exposureProgram: String(raw.ExposureProgram) } : {}),
    ...(raw.MeteringMode ? { meteringMode: String(raw.MeteringMode) } : {}),
    ...(raw.WhiteBalance ? { whiteBalance: String(raw.WhiteBalance) } : {}),
    ...(raw.Flash ? { flash: String(raw.Flash) } : {}),
    colorSpace:
      raw.ColorSpace === 1 || String(raw.ColorSpace || '').toLowerCase() === 'srgb'
        ? 'sRGB'
        : raw.ColorSpace
          ? String(raw.ColorSpace)
          : 'sRGB',
    ...(raw.Software ? { software: String(raw.Software).trim() } : {}),
    ...(raw.Artist ? { artist: String(raw.Artist).trim() } : {}),
    ...(raw.Copyright ? { copyright: String(raw.Copyright).trim() } : {}),
    ...(gps ? { gps } : {}),
  };

  return { exif, dateTaken: formatWallClockDate(dateCandidate) };
}

type DecodedSource =
  | { kind: 'bitmap'; source: ImageBitmap; width: number; height: number }
  | { kind: 'img'; source: HTMLImageElement; width: number; height: number; objectUrl: string };

async function decodeImageFile(file: File): Promise<DecodedSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { kind: 'bitmap', source: bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      // Fallback to <img> element decoding
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error(`浏览器无法解码图片 "${file.name}"（若为 HEIC 请在 Safari 上传或转为 JPG/WebP）`));
      el.src = objectUrl;
    });
    return {
      kind: 'img',
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      objectUrl,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function disposeDecoded(decoded: DecodedSource) {
  if (decoded.kind === 'bitmap') {
    decoded.source.close();
  } else {
    URL.revokeObjectURL(decoded.objectUrl);
  }
}

function fitDimensions(width: number, height: number, maxEdge: number): { w: number; h: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { w: width, h: height };
  const scale = maxEdge / longest;
  return {
    w: Math.max(1, Math.round(width * scale)),
    h: Math.max(1, Math.round(height * scale)),
  };
}

function drawToCanvas(decoded: DecodedSource, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D 图像处理');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(decoded.source, 0, 0, w, h);
  return canvas;
}

async function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const webp = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((blob) => resolve(blob), 'image/webp', quality)
  );
  if (webp && webp.type === 'image/webp') return webp;

  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality)
  );
  if (!jpeg) throw new Error('图像编码失败');
  return jpeg;
}

function computeHistogramAndPaletteFromDecoded(decoded: DecodedSource): {
  histogram: number[];
  palette: string[];
} {
  // 1. 32-bin luminance histogram on 160px sample
  const histSize = fitDimensions(decoded.width, decoded.height, 160);
  const histCanvas = drawToCanvas(decoded, histSize.w, histSize.h);
  const histData = histCanvas
    .getContext('2d')!
    .getImageData(0, 0, histSize.w, histSize.h).data;

  const bins = new Array<number>(32).fill(0);
  for (let i = 0; i < histData.length; i += 4) {
    const lum = 0.2126 * histData[i] + 0.7152 * histData[i + 1] + 0.0722 * histData[i + 2];
    const bin = Math.min(31, Math.floor((lum / 256) * 32));
    bins[bin]++;
  }
  const maxBin = Math.max(...bins, 1);
  const histogram = bins.map((c) => Math.round((c / maxBin) * 100));

  // 2. 4-swatch pigment palette on 48px sample
  const palSize = fitDimensions(decoded.width, decoded.height, 48);
  const palCanvas = drawToCanvas(decoded, palSize.w, palSize.h);
  const palData = palCanvas
    .getContext('2d')!
    .getImageData(0, 0, palSize.w, palSize.h).data;

  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
  for (let i = 0; i < palData.length; i += 4) {
    const r = palData[i];
    const g = palData[i + 1];
    const b = palData[i + 2];
    const key = `${Math.floor(r / 32)}-${Math.floor(g / 32)}-${Math.floor(b / 32)}`;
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

  const selected: typeof ranked = [];
  for (const candidate of ranked) {
    if (selected.length >= 4) break;
    const isDistinct = selected.every(
      (s) => Math.hypot(s.r - candidate.r, s.g - candidate.g, s.b - candidate.b) > 38
    );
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

/**
 * Processes an image completely inside the browser:
 * - Extracts full EXIF / GPS / dateTaken
 * - Computes 32-bin luminance histogram & 4-swatch palette
 * - Encodes 3 responsive WebP renditions (800 / 1600 / 2600px) + 24px LQIP
 * The raw original file is discarded and never sent to or stored in R2.
 */
export async function processPhotoInBrowser(file: File): Promise<ProcessedPhotoPayload> {
  const [{ exif, dateTaken }, hash, decoded] = await Promise.all([
    extractBrowserExif(file),
    hashFileShort(file),
    decodeImageFile(file),
  ]);

  try {
    const { width, height } = decoded;
    const { histogram, palette } = computeHistogramAndPaletteFromDecoded(decoded);

    const lqipSize = fitDimensions(width, height, 24);
    const lqipCanvas = drawToCanvas(decoded, lqipSize.w, lqipSize.h);
    const lqip = lqipCanvas.toDataURL('image/webp', 0.45);

    const thumbSize = fitDimensions(width, height, 800);
    const mediumSize = fitDimensions(width, height, 1600);
    const fullSize = fitDimensions(width, height, 2600);

    const thumbBlob = await canvasToBlob(drawToCanvas(decoded, thumbSize.w, thumbSize.h), 0.82);
    const mediumBlob = await canvasToBlob(drawToCanvas(decoded, mediumSize.w, mediumSize.h), 0.86);
    const fullBlob = await canvasToBlob(drawToCanvas(decoded, fullSize.w, fullSize.h), 0.9);

    const slug = slugifyName(file.name);
    const id = `${slug}-${hash}`;
    const ext = (file.name.split('.').pop() || 'WEBP').toUpperCase();

    return {
      id,
      slug,
      defaultTitle: humanizeFilename(file.name),
      dateTaken,
      width,
      height,
      aspectRatio: Math.round((width / height) * 1000) / 1000,
      originalBytes: file.size,
      totalCompressedBytes: thumbBlob.size + mediumBlob.size + fullBlob.size,
      format: ext === 'JPG' ? 'JPEG' : ext,
      palette,
      histogram,
      exif,
      lqip,
      previewUrl: URL.createObjectURL(thumbBlob),
      renditions: {
        thumb: thumbBlob,
        medium: mediumBlob,
        full: fullBlob,
      },
    };
  } finally {
    disposeDecoded(decoded);
  }
}
