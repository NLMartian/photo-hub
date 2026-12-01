import type { PhotoExif, PhotoItem } from '../types/photo';

const MONTH_NAMES_EN = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

const MONTH_NAMES_ZH = [
  '一月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '十一月',
  '十二月',
];

export function getMonthLabelEn(month: number): string {
  return MONTH_NAMES_EN[Math.max(0, Math.min(11, month - 1))] || '';
}

export function getMonthLabelZh(month: number): string {
  return MONTH_NAMES_ZH[Math.max(0, Math.min(11, month - 1))] || '';
}

export function formatShortDate(photo: PhotoItem): string {
  const m = String(photo.month).padStart(2, '0');
  const d = String(photo.day).padStart(2, '0');
  return `${photo.year}.${m}.${d}`;
}

export function formatMonthDay(photo: PhotoItem): string {
  const m = String(photo.month).padStart(2, '0');
  const d = String(photo.day).padStart(2, '0');
  return `${m}.${d}`;
}

export function formatFullTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatAspectRatioLabel(width: number, height: number): string {
  if (!width || !height) return '—';
  const ratio = width / height;
  const known: [number, string][] = [
    [1, '1:1'],
    [4 / 3, '4:3'],
    [3 / 4, '3:4'],
    [3 / 2, '3:2'],
    [2 / 3, '2:3'],
    [5 / 4, '5:4'],
    [4 / 5, '4:5'],
    [16 / 9, '16:9'],
    [9 / 16, '9:16'],
    [2.35, '2.35:1'],
  ];
  for (const [val, label] of known) {
    if (Math.abs(ratio - val) < 0.05) return label;
  }
  return `${ratio.toFixed(2)}:1`;
}

export function formatExifInline(exif: PhotoExif): string {
  const parts: string[] = [];
  if (exif.focalLength) parts.push(`${exif.focalLength}mm`);
  if (exif.fNumber) parts.push(`f/${exif.fNumber}`);
  if (exif.exposureTimeFormatted) parts.push(exif.exposureTimeFormatted);
  if (exif.iso) parts.push(`ISO ${exif.iso}`);
  return parts.join(' · ');
}

export function formatGpsCoords(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}°${latDir}, ${Math.abs(lon).toFixed(4)}°${lonDir}`;
}

export interface TimelineChapter {
  key: string; // e.g. "2026-11"
  year: number;
  month: number;
  labelEn: string;
  labelZh: string;
  photos: PhotoItem[];
}

export function groupPhotosByTimeline(photos: PhotoItem[]): TimelineChapter[] {
  const map = new Map<string, TimelineChapter>();
  for (const photo of photos) {
    const key = `${photo.year}-${String(photo.month).padStart(2, '0')}`;
    let chapter = map.get(key);
    if (!chapter) {
      chapter = {
        key,
        year: photo.year,
        month: photo.month,
        labelEn: getMonthLabelEn(photo.month),
        labelZh: getMonthLabelZh(photo.month),
        photos: [],
      };
      map.set(key, chapter);
    }
    chapter.photos.push(photo);
  }
  return [...map.values()].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    return b.month - a.month;
  });
}
