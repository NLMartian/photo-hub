import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { PhotoItem } from '../types/photo';
import { formatExifInline, formatMonthDay } from '../utils/format';

interface PhotoFrameProps {
  photo: PhotoItem;
  plateNumber: number;
  variant?: 'editorial' | 'compact';
  onSelect: (photo: PhotoItem) => void;
}

export function PhotoFrame({
  photo,
  plateNumber,
  variant = 'editorial',
  onSelect,
}: PhotoFrameProps) {
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const exifSummary = formatExifInline(photo.exif);
  const plateStr = String(plateNumber).padStart(2, '0');

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [photo.assets.thumb]);

  return (
    <figure className="group animate-gallery-in flex flex-col">
      <button
        type="button"
        onClick={() => onSelect(photo)}
        className="relative block w-full overflow-hidden text-left focus:outline-none focus-visible:ring-2 cursor-pointer"
        style={{
          aspectRatio: `${photo.width} / ${photo.height}`,
          backgroundColor: 'var(--bg-subtle)',
          boxShadow: 'var(--frame-shadow)',
          transition: 'box-shadow 420ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        aria-label={`查看照片 ${photo.title}`}
      >
        {/* Instant LQIP blur-up layer */}
        <div
          aria-hidden="true"
          className="absolute inset-0 scale-105 bg-cover bg-center blur-xl transition-opacity duration-700"
          style={{
            backgroundImage: `url(${photo.assets.lqip})`,
            opacity: loaded ? 0 : 1,
          }}
        />

        {/* Crisp WebP Image */}
        <img
          ref={imgRef}
          src={photo.assets.thumb}
          srcSet={`${photo.assets.thumb} 800w, ${photo.assets.medium} 1600w`}
          sizes={
            variant === 'compact'
              ? '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
              : '(max-width: 768px) 100vw, (max-width: 1280px) 60vw, 900px'
          }
          alt={photo.title}
          width={photo.width}
          height={photo.height}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          className="relative h-full w-full object-cover transition-all duration-700 ease-out group-hover:scale-[1.018]"
          style={{
            opacity: loaded ? 1 : 0,
          }}
        />

        {/* Subtle museum hover veil with EXIF preview in compact mode */}
        <div
          className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background:
              'linear-gradient(to top, rgba(12,12,13,0.62) 0%, rgba(12,12,13,0.06) 42%, transparent 100%)',
          }}
        >
          <div className="flex justify-end">
            <span className="font-mono-tech rounded-full bg-black/45 px-2.5 py-0.5 text-[10px] tracking-[0.14em] text-white/90 backdrop-blur-sm">
              EXIF
            </span>
          </div>
          {variant === 'compact' && (
            <div className="space-y-0.5 text-white">
              <div className="font-serif-editorial text-base leading-snug tracking-wide">
                {photo.title}
              </div>
              {exifSummary && (
                <div className="font-mono-tech text-[10px] tracking-wide text-white/75">
                  {exifSummary}
                </div>
              )}
            </div>
          )}
        </div>
      </button>

      {/* Archival Exhibition Plate Caption (Editorial Timeline mode) */}
      {variant === 'editorial' && (
        <figcaption className="mt-3 flex items-baseline justify-between gap-4 px-0.5">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-baseline gap-2.5">
              <span
                className="font-mono-tech shrink-0 text-[10px] tracking-[0.16em]"
                style={{ color: 'var(--fg-muted)' }}
              >
                NO.{plateStr}
              </span>
              <h3 className="font-serif-editorial truncate text-lg leading-snug font-medium tracking-wide">
                {photo.title}
              </h3>
            </div>

            <div
              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs"
              style={{ color: 'var(--fg-muted)' }}
            >
              <span className="font-mono-tech text-[11px]">{formatMonthDay(photo)}</span>
              {photo.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 opacity-70" strokeWidth={1.6} />
                  <span>{photo.location}</span>
                </span>
              )}
            </div>
          </div>

          <div className="hidden shrink-0 text-right sm:block">
            {photo.exif.camera && (
              <div
                className="font-mono-tech text-[10px] tracking-wide"
                style={{ color: 'var(--fg-secondary)' }}
              >
                {photo.exif.camera}
              </div>
            )}
            {exifSummary && (
              <div
                className="font-mono-tech text-[10px] tracking-tight"
                style={{ color: 'var(--fg-muted)' }}
              >
                {exifSummary}
              </div>
            )}
          </div>
        </figcaption>
      )}
    </figure>
  );
}
