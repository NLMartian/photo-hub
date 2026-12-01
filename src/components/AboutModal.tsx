import { useEffect } from 'react';
import { ExternalLink, Mail, X } from 'lucide-react';
import { siteConfig } from '../config/site';

export interface GearSummaryItem {
  camera: string;
  count: number;
  lenses: string[];
}

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  stats: {
    total: number;
    yearSpan: string;
    cameraCount: number;
    storageMode: string;
  };
  gear: GearSummaryItem[];
  onSelectCamera?: (camera: string) => void;
}

export function AboutModal({ open, onClose, stats, gear, onSelectCamera }: AboutModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="animate-lightbox-in fixed inset-0 z-50 flex items-center justify-center p-5 backdrop-blur-sm"
      style={{ backgroundColor: 'rgba(12, 12, 13, 0.56)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="关于摄影集"
    >
      <div
        className="relative max-h-[88vh] w-full max-w-xl overflow-y-auto border p-7 sm:p-10"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--frame-shadow-hover)',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="absolute top-5 right-5 flex h-8 w-8 items-center justify-center rounded-full border transition-opacity hover:opacity-70 cursor-pointer"
          style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
        >
          <X className="h-4 w-4" strokeWidth={1.6} />
        </button>

        <div className="space-y-6">
          <header className="space-y-1.5">
            <div
              className="font-mono-tech text-[10px] tracking-[0.22em] uppercase"
              style={{ color: 'var(--accent)' }}
            >
              COLOPHON · ARCHIVE
            </div>
            <h2 className="font-serif-editorial text-3xl font-medium tracking-[0.08em]">
              {siteConfig.brand} · {siteConfig.brandSub}
            </h2>
            <p className="text-xs tracking-wide" style={{ color: 'var(--fg-muted)' }}>
              Photography by {siteConfig.photographer}
            </p>
          </header>

          <div className="space-y-3 text-sm leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
            {siteConfig.bio.map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>

          {/* Archive Metrics */}
          <div
            className="grid grid-cols-3 gap-4 border-y py-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <div>
              <div className="font-mono-tech text-lg font-medium">{stats.total}</div>
              <div className="font-mono-tech text-[10px] tracking-widest uppercase" style={{ color: 'var(--fg-muted)' }}>
                FRAMES
              </div>
            </div>
            <div>
              <div className="font-mono-tech text-lg font-medium">{stats.yearSpan}</div>
              <div className="font-mono-tech text-[10px] tracking-widest uppercase" style={{ color: 'var(--fg-muted)' }}>
                TIMELINE
              </div>
            </div>
            <div>
              <div className="font-mono-tech text-lg font-medium">{stats.cameraCount}</div>
              <div className="font-mono-tech text-[10px] tracking-widest uppercase" style={{ color: 'var(--fg-muted)' }}>
                CAMERAS
              </div>
            </div>
          </div>

          {/* Dynamic EXIF-Derived Gear List */}
          {gear.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div
                  className="font-mono-tech text-[10px] tracking-[0.2em] uppercase"
                  style={{ color: 'var(--fg-muted)' }}
                >
                  SELECTED GEAR · FROM EXIF
                </div>
                {onSelectCamera && (
                  <span
                    className="font-mono-tech text-[10px]"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    CLICK TO FILTER
                  </span>
                )}
              </div>
              <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {gear.map((item) => (
                  <li
                    key={item.camera}
                    className="py-2 first:pt-0 last:pb-0"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <button
                      type="button"
                      disabled={!onSelectCamera}
                      onClick={() => onSelectCamera?.(item.camera)}
                      className={`group w-full text-left ${
                        onSelectCamera ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span
                          className="font-mono-tech text-xs font-medium transition-colors group-hover:opacity-75"
                          style={{ color: 'var(--fg)' }}
                        >
                          {item.camera}
                        </span>
                        <span
                          className="font-mono-tech shrink-0 text-[10px]"
                          style={{ color: 'var(--fg-muted)' }}
                        >
                          {item.count} {item.count === 1 ? 'FRAME' : 'FRAMES'}
                        </span>
                      </div>
                      {item.lenses.length > 0 && (
                        <div
                          className="font-mono-tech mt-0.5 text-[11px] leading-relaxed"
                          style={{ color: 'var(--fg-muted)' }}
                        >
                          {item.lenses.join(' · ')}
                        </div>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Contact Links */}
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
            {siteConfig.links.email && (
              <a
                href={`mailto:${siteConfig.links.email}`}
                className="inline-flex items-center gap-1.5 transition-opacity hover:opacity-75"
                style={{ color: 'var(--accent)' }}
              >
                <Mail className="h-3.5 w-3.5" />
                <span>{siteConfig.links.email}</span>
              </a>
            )}
            {siteConfig.links.instagram && (
              <a
                href={siteConfig.links.instagram}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 transition-opacity hover:opacity-75"
                style={{ color: 'var(--fg-secondary)' }}
              >
                <span>Instagram</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {siteConfig.links.github && (
              <a
                href={siteConfig.links.github}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 transition-opacity hover:opacity-75"
                style={{ color: 'var(--fg-secondary)' }}
              >
                <span>GitHub</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
