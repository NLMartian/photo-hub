import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Aperture,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Contrast,
  ExternalLink,
  Gauge,
  Info,
  MapPin,
  Maximize2,
  Minimize2,
  PenLine,
  X,
} from 'lucide-react';
import type { PhotoItem } from '../types/photo';
import {
  formatAspectRatioLabel,
  formatFileSize,
  formatFullTimestamp,
  formatGpsCoords,
  formatShortDate,
} from '../utils/format';
import { Histogram } from './Histogram';

interface LightboxProps {
  photos: PhotoItem[];
  activeIndex: number;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onEditPhoto?: (photo: PhotoItem) => void;
}

export function Lightbox({
  photos,
  activeIndex,
  onClose,
  onNavigate,
  onEditPhoto,
}: LightboxProps) {
  const photo = photos[activeIndex];
  const [showExif, setShowExif] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [paperMat, setPaperMat] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const stageImgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = stageImgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [photo?.id, fullscreen]);

  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex < photos.length - 1;

  const goPrev = useCallback(() => {
    if (hasPrev) {
      setImgLoaded(false);
      onNavigate(activeIndex - 1);
    }
  }, [hasPrev, activeIndex, onNavigate]);

  const goNext = useCallback(() => {
    if (hasNext) {
      setImgLoaded(false);
      onNavigate(activeIndex + 1);
    }
  }, [hasNext, activeIndex, onNavigate]);

  // Lock body scroll while lightbox is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (fullscreen) setFullscreen(false);
        else onClose();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key.toLowerCase() === 'i') {
        if (fullscreen) setFullscreen(false);
        setShowExif((v) => !v);
      } else if (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'f') {
        setFullscreen((v) => !v);
      } else if (e.key.toLowerCase() === 'm') {
        setPaperMat((v) => !v);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goPrev, goNext, onClose, fullscreen]);

  // Preload adjacent medium images for instant navigation
  useEffect(() => {
    const preload = (idx: number) => {
      const p = photos[idx];
      if (!p) return;
      const img = new Image();
      img.src = p.assets.medium;
    };
    preload(activeIndex - 1);
    preload(activeIndex + 1);
  }, [activeIndex, photos]);

  if (!photo) return null;

  const handleCopyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      setTimeout(() => setCopiedHex(null), 1400);
    } catch {
      // Ignore clipboard failures
    }
  };

  const surfaceBg = paperMat ? '#F4F1EA' : '#0B0B0C';
  const surfaceText = paperMat ? '#171614' : '#F2EFE9';
  const surfaceMuted = paperMat ? 'rgba(23,22,20,0.52)' : 'rgba(242,239,233,0.52)';
  const surfaceBorder = paperMat ? 'rgba(23,22,20,0.10)' : 'rgba(242,239,233,0.10)';

  const { exif } = photo;
  const specRows: { label: string; value: string }[] = [
    ...(exif.exposureBiasFormatted
      ? [{ label: '曝光补偿', value: exif.exposureBiasFormatted }]
      : []),
    ...(exif.exposureProgram ? [{ label: '曝光模式', value: exif.exposureProgram }] : []),
    ...(exif.meteringMode ? [{ label: '测光模式', value: exif.meteringMode }] : []),
    ...(exif.whiteBalance ? [{ label: '白平衡', value: exif.whiteBalance }] : []),
    ...(exif.flash ? [{ label: '闪光灯', value: exif.flash }] : []),
    {
      label: '像素尺寸',
      value: `${photo.width} × ${photo.height} (${formatAspectRatioLabel(photo.width, photo.height)})`,
    },
    ...(exif.colorSpace ? [{ label: '色彩空间', value: exif.colorSpace }] : []),
    { label: '源文件', value: `${photo.format} · ${formatFileSize(photo.fileSizeBytes)}` },
    { label: '拍摄时间', value: formatFullTimestamp(photo.dateTaken) },
    ...(exif.software ? [{ label: '后期软件', value: exif.software }] : []),
  ];

  return (
    <div
      className="animate-lightbox-in fixed inset-0 z-50 flex h-dvh flex-col transition-colors duration-300"
      style={{ backgroundColor: surfaceBg, color: surfaceText }}
      role="dialog"
      aria-modal="true"
      aria-label={`照片详情：${photo.title}`}
    >
      {/* Top Bar (hidden in fullscreen immersive view) */}
      {!fullscreen && (
        <header
          className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4 sm:px-6"
          style={{ borderColor: surfaceBorder }}
        >
          <div className="flex min-w-0 items-baseline gap-2.5 sm:gap-3">
            <span
              className="font-mono-tech shrink-0 text-xs tracking-[0.16em]"
              style={{ color: surfaceMuted }}
            >
              {String(activeIndex + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}
            </span>
            <span
              className="hidden h-3 w-px sm:inline-block"
              style={{ backgroundColor: surfaceBorder }}
            />
            <h2 className="font-serif-editorial truncate text-base tracking-wide sm:text-lg">
              {photo.title}
            </h2>
            <span
              className="font-mono-tech hidden text-[11px] md:inline"
              style={{ color: surfaceMuted }}
            >
              {formatShortDate(photo)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {onEditPhoto && (
              <ToolbarButton
                onClick={() => onEditPhoto(photo)}
                title="编辑这张照片的文案（本地开发模式）"
                paperMat={paperMat}
                label="编辑"
              >
                <PenLine className="h-3.5 w-3.5" strokeWidth={1.6} />
              </ToolbarButton>
            )}

            <ToolbarButton
              onClick={() => setPaperMat((v) => !v)}
              title="切换画廊底色 (M)"
              active={paperMat}
              paperMat={paperMat}
            >
              <Contrast className="h-4 w-4" strokeWidth={1.6} />
            </ToolbarButton>

            <ToolbarButton
              onClick={() => setFullscreen(true)}
              title="全屏查看图片 (Z)"
              active={fullscreen}
              paperMat={paperMat}
            >
              <Maximize2 className="h-4 w-4" strokeWidth={1.6} />
            </ToolbarButton>

            <ToolbarButton
              onClick={() => setShowExif((v) => !v)}
              title="展开/收起 EXIF 信息 (I)"
              active={showExif}
              paperMat={paperMat}
              label="EXIF"
            >
              <Info className="h-4 w-4" strokeWidth={1.6} />
            </ToolbarButton>

            <ToolbarButton onClick={onClose} title="关闭 (Esc)" paperMat={paperMat}>
              <X className="h-4 w-4" strokeWidth={1.7} />
            </ToolbarButton>
          </div>
        </header>
      )}

      {/* Main Content Area: Stage + Collapsible EXIF Drawer */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Image Stage */}
        <div
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden select-none"
        >
          {/* Floating Exit-Fullscreen Button */}
          {fullscreen && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFullscreen(false);
              }}
              aria-label="退出全屏"
              title="恢复详情视图 (Esc / Z)"
              className="absolute top-4 right-4 z-30 flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-md transition-all hover:scale-105 cursor-pointer"
              style={{
                borderColor: surfaceBorder,
                backgroundColor: paperMat ? 'rgba(255,255,255,0.78)' : 'rgba(18,18,20,0.72)',
                color: surfaceText,
              }}
            >
              <Minimize2 className="h-4 w-4" strokeWidth={1.6} />
            </button>
          )}

          {/* Prev / Next Navigation Buttons */}
          {hasPrev && !fullscreen && (
            <button
              type="button"
              onClick={goPrev}
              aria-label="上一张"
              className="absolute top-1/2 left-3 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border backdrop-blur-md transition-all hover:scale-105 sm:left-5 sm:h-10 sm:w-10 cursor-pointer"
              style={{
                borderColor: surfaceBorder,
                backgroundColor: paperMat ? 'rgba(255,255,255,0.72)' : 'rgba(18,18,20,0.68)',
                color: surfaceText,
              }}
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.5} />
            </button>
          )}
          {hasNext && !fullscreen && (
            <button
              type="button"
              onClick={goNext}
              aria-label="下一张"
              className="absolute top-1/2 right-3 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border backdrop-blur-md transition-all hover:scale-105 sm:right-5 sm:h-10 sm:w-10 cursor-pointer"
              style={{
                borderColor: surfaceBorder,
                backgroundColor: paperMat ? 'rgba(255,255,255,0.72)' : 'rgba(18,18,20,0.68)',
                color: surfaceText,
              }}
            >
              <ChevronRight className="h-5 w-5" strokeWidth={1.5} />
            </button>
          )}

          {/* Photo Viewport: Absolute inset-0 guarantees definite height on iOS Safari & WebKit flexbox */}
          <div
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              if (fullscreen) setFullscreen(false);
              else onClose();
            }}
            className={`absolute inset-0 flex items-center justify-center overflow-hidden ${
              fullscreen
                ? 'cursor-zoom-out p-2 sm:p-4'
                : 'p-3 sm:p-8 sm:pb-16 lg:p-12 lg:pb-16'
            }`}
          >
            {!imgLoaded && (
              <img
                src={photo.assets.lqip}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 m-auto max-h-full max-w-full object-contain p-3 blur-xl sm:p-8"
              />
            )}
            <img
              ref={stageImgRef}
              key={photo.id}
              src={fullscreen ? photo.assets.full : photo.assets.medium}
              alt={photo.title}
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgLoaded(true)}
              onClick={(e) => {
                e.stopPropagation();
                setFullscreen((v) => !v);
              }}
              className={`relative max-h-full max-w-full object-contain transition-opacity duration-300 ${
                fullscreen ? 'cursor-zoom-out' : 'cursor-zoom-in'
              }`}
              style={{
                opacity: imgLoaded ? 1 : 0.4,
                boxShadow: paperMat
                  ? '0 20px 55px -20px rgba(23, 22, 20, 0.25)'
                  : '0 24px 64px -18px rgba(0, 0, 0, 0.72)',
              }}
            />
          </div>

          {/* Subtle Bottom Filmstrip (windowed around active frame for 100+ photo archives) */}
          {photos.length > 1 && !fullscreen && (
            <div className="pointer-events-none absolute right-0 bottom-3 left-0 z-10 hidden justify-center sm:flex">
              <div
                className="pointer-events-auto flex max-w-[85%] items-center gap-1.5 overflow-x-auto rounded-full border px-2.5 py-1.5 backdrop-blur-md"
                style={{
                  borderColor: surfaceBorder,
                  backgroundColor: paperMat ? 'rgba(255,255,255,0.72)' : 'rgba(18,18,20,0.68)',
                }}
              >
                {(() => {
                  const windowRadius = 8;
                  const start = Math.max(
                    0,
                    Math.min(activeIndex - windowRadius, photos.length - (windowRadius * 2 + 1))
                  );
                  const end = Math.min(photos.length, start + windowRadius * 2 + 1);
                  return photos.slice(start, end).map((item, offset) => {
                    const idx = start + offset;
                    const isCurrent = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setImgLoaded(false);
                          onNavigate(idx);
                        }}
                        title={item.title}
                        className="relative h-8 w-8 shrink-0 overflow-hidden rounded-sm transition-all cursor-pointer"
                        style={{
                          opacity: isCurrent ? 1 : 0.45,
                          outline: isCurrent
                            ? `1.5px solid ${paperMat ? '#8B5E3C' : '#C49A6C'}`
                            : 'none',
                          outlineOffset: '1px',
                        }}
                      >
                        <img
                          src={item.assets.thumb}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  });
                })()}
              </div>
            </div>
          )}
        </div>

        {/* Detailed EXIF Inspector Drawer */}
        {showExif && !fullscreen && (
          <aside
            className="max-h-[42dvh] w-full shrink-0 overflow-y-auto border-t px-5 py-5 lg:max-h-none lg:w-[360px] lg:border-t-0 lg:border-l lg:px-6 lg:py-6"
            style={{
              borderColor: surfaceBorder,
              backgroundColor: paperMat ? '#FAF8F3' : '#121214',
            }}
            aria-label="照片详细 EXIF 参数"
          >
            <div className="space-y-6">
              {/* Editorial Story Header */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono-tech text-[10px] tracking-[0.2em] uppercase"
                    style={{ color: paperMat ? '#8B5E3C' : '#C49A6C' }}
                  >
                    {photo.series ? photo.series : 'ARCHIVE'} · {formatShortDate(photo)}
                  </span>
                </div>

                <h3 className="font-serif-editorial text-2xl leading-tight font-medium tracking-wide">
                  {photo.title}
                </h3>

                {photo.caption && (
                  <p
                    className="text-xs leading-relaxed"
                    style={{ color: paperMat ? '#524F4A' : 'rgba(242,239,233,0.72)' }}
                  >
                    {photo.caption}
                  </p>
                )}

                {photo.location && (
                  <div
                    className="flex items-center gap-1.5 pt-0.5 text-xs"
                    style={{ color: surfaceMuted }}
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                    <span>{photo.location}</span>
                  </div>
                )}

                {photo.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {photo.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border px-2 py-0.5 text-[10px] tracking-wide"
                        style={{
                          borderColor: surfaceBorder,
                          color: surfaceMuted,
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="h-px" style={{ backgroundColor: surfaceBorder }} />

              {/* Core Exposure Quartet */}
              <div>
                <div
                  className="font-mono-tech mb-2.5 text-[10px] tracking-[0.18em] uppercase"
                  style={{ color: surfaceMuted }}
                >
                  EXPOSURE PARAMETERS
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <ExposureCell
                    icon={<Camera className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    label="FOCAL"
                    value={
                      exif.focalLength
                        ? `${exif.focalLength}mm`
                        : exif.focalLength35mm
                          ? `${exif.focalLength35mm}mm`
                          : '—'
                    }
                    sub={
                      exif.focalLength35mm &&
                      exif.focalLength &&
                      Math.abs(exif.focalLength35mm - exif.focalLength) >= 2
                        ? `eq. ${exif.focalLength35mm}mm`
                        : undefined
                    }
                    paperMat={paperMat}
                  />
                  <ExposureCell
                    icon={<Aperture className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    label="APERTURE"
                    value={exif.fNumber ? `f/${exif.fNumber}` : '—'}
                    paperMat={paperMat}
                  />
                  <ExposureCell
                    icon={<Clock className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    label="SHUTTER"
                    value={exif.exposureTimeFormatted || '—'}
                    paperMat={paperMat}
                  />
                  <ExposureCell
                    icon={<Gauge className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    label="ISO"
                    value={exif.iso ? `${exif.iso}` : '—'}
                    paperMat={paperMat}
                  />
                </div>
              </div>

              {/* Camera & Lens Equipment Card */}
              {(exif.camera || exif.lens) && (
                <div
                  className="rounded-sm border p-3.5"
                  style={{
                    borderColor: surfaceBorder,
                    backgroundColor: paperMat
                      ? 'rgba(23,22,20,0.025)'
                      : 'rgba(255,255,255,0.025)',
                  }}
                >
                  <div
                    className="font-mono-tech mb-1 text-[10px] tracking-[0.18em] uppercase"
                    style={{ color: surfaceMuted }}
                  >
                    EQUIPMENT
                  </div>
                  {exif.camera && (
                    <div className="text-sm font-medium tracking-wide">{exif.camera}</div>
                  )}
                  {exif.lens && (
                    <div
                      className="font-mono-tech mt-0.5 text-[11px]"
                      style={{ color: surfaceMuted }}
                    >
                      {exif.lens}
                    </div>
                  )}
                </div>
              )}

              {/* Tonal Luminance Histogram */}
              <Histogram bins={photo.histogram} darkSurface={!paperMat} />

              {/* Dominant Pigment Palette */}
              {photo.palette.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span
                      className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
                      style={{ color: surfaceMuted }}
                    >
                      TONAL PALETTE
                    </span>
                    <span className="font-mono-tech text-[10px]" style={{ color: surfaceMuted }}>
                      {copiedHex ? `COPIED ${copiedHex}` : 'CLICK TO COPY'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {photo.palette.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => handleCopyHex(hex)}
                        className="group flex flex-col items-start gap-1.5 text-left cursor-pointer"
                        title={`复制色值 ${hex}`}
                      >
                        <div
                          className="flex h-7 w-full items-center justify-center rounded-sm border transition-transform group-hover:scale-[1.03]"
                          style={{
                            backgroundColor: hex,
                            borderColor: surfaceBorder,
                          }}
                        >
                          {copiedHex === hex && (
                            <Check className="h-3.5 w-3.5 text-white drop-shadow" />
                          )}
                        </div>
                        <span
                          className="font-mono-tech text-[10px]"
                          style={{ color: surfaceMuted }}
                        >
                          {hex}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Technical Specifications */}
              <div className="space-y-2">
                <div
                  className="font-mono-tech text-[10px] tracking-[0.18em] uppercase"
                  style={{ color: surfaceMuted }}
                >
                  TECHNICAL METADATA
                </div>
                <dl className="divide-y text-xs" style={{ borderColor: surfaceBorder }}>
                  {specRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-baseline justify-between gap-4 py-2"
                      style={{ borderColor: surfaceBorder }}
                    >
                      <dt className="shrink-0" style={{ color: surfaceMuted }}>
                        {row.label}
                      </dt>
                      <dd className="font-mono-tech truncate text-right text-[11px]">
                        {row.value}
                      </dd>
                    </div>
                  ))}

                  {exif.gps && (
                    <div
                      className="flex items-baseline justify-between gap-4 py-2"
                      style={{ borderColor: surfaceBorder }}
                    >
                      <dt className="shrink-0" style={{ color: surfaceMuted }}>
                        地理坐标
                      </dt>
                      <dd className="text-right">
                        <a
                          href={`https://www.google.com/maps?q=${exif.gps.latitude},${exif.gps.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono-tech inline-flex items-center gap-1 text-[11px] underline-offset-4 hover:underline"
                          style={{ color: paperMat ? '#8B5E3C' : '#C49A6C' }}
                        >
                          <span>{formatGpsCoords(exif.gps.latitude, exif.gps.longitude)}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Keyboard Hints */}
              <div
                className="font-mono-tech hidden items-center justify-between border-t pt-4 text-[10px] lg:flex"
                style={{ borderColor: surfaceBorder, color: surfaceMuted }}
              >
                <span>←/→ 切换</span>
                <span>Z 全屏</span>
                <span>M 底色</span>
                <span>I 参数</span>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function ExposureCell({
  icon,
  label,
  value,
  sub,
  paperMat,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  paperMat: boolean;
}) {
  return (
    <div
      className="rounded-sm border px-3 py-2.5"
      style={{
        borderColor: paperMat ? 'rgba(23,22,20,0.09)' : 'rgba(242,239,233,0.09)',
        backgroundColor: paperMat ? 'rgba(23,22,20,0.02)' : 'rgba(255,255,255,0.025)',
      }}
    >
      <div
        className="flex items-center gap-1.5 text-[10px] tracking-[0.14em]"
        style={{ color: paperMat ? 'rgba(23,22,20,0.5)' : 'rgba(242,239,233,0.48)' }}
      >
        {icon}
        <span className="font-mono-tech">{label}</span>
      </div>
      <div className="font-mono-tech mt-1 text-sm font-medium">{value}</div>
      {sub && (
        <div
          className="font-mono-tech text-[10px]"
          style={{ color: paperMat ? 'rgba(23,22,20,0.45)' : 'rgba(242,239,233,0.42)' }}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

function ToolbarButton({
  children,
  onClick,
  title,
  active,
  paperMat,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
  paperMat: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors cursor-pointer"
      style={{
        borderColor: active
          ? paperMat
            ? '#8B5E3C'
            : '#C49A6C'
          : paperMat
            ? 'rgba(23,22,20,0.12)'
            : 'rgba(242,239,233,0.14)',
        backgroundColor: active
          ? paperMat
            ? 'rgba(139,94,60,0.12)'
            : 'rgba(196,154,108,0.16)'
          : 'transparent',
        color: paperMat ? '#171614' : '#F2EFE9',
      }}
    >
      {children}
      {label && <span className="font-mono-tech hidden text-[10px] tracking-wider sm:inline">{label}</span>}
    </button>
  );
}
