import { useEffect, useMemo, useRef, useState } from 'react';
import type { PhotoItem } from '../types/photo';
import { groupPhotosByTimeline, type TimelineChapter } from '../utils/format';
import { PhotoFrame } from './PhotoFrame';

interface TimelineViewProps {
  photos: PhotoItem[];
  onSelectPhoto: (photo: PhotoItem) => void;
}

export function TimelineView({ photos, onSelectPhoto }: TimelineViewProps) {
  const chapters = useMemo(() => groupPhotosByTimeline(photos), [photos]);
  const [activeKey, setActiveKey] = useState<string>(chapters[0]?.key || '');
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());

  // Compute global archival plate numbers (newest = highest or 1..N; 1..N feels like exhibition plates)
  const plateIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    photos.forEach((p, idx) => map.set(p.id, idx + 1));
    return map;
  }, [photos]);

  useEffect(() => {
    if (chapters.length > 0 && !chapters.some((c) => c.key === activeKey)) {
      setActiveKey(chapters[0].key);
    }
  }, [chapters, activeKey]);

  useEffect(() => {
    if (chapters.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const key = visible[0].target.getAttribute('data-chapter-key');
          if (key) setActiveKey(key);
        }
      },
      {
        rootMargin: '-18% 0px -58% 0px',
        threshold: 0.01,
      }
    );

    sectionRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [chapters]);

  const scrollToChapter = (key: string) => {
    const el = sectionRefs.current.get(key);
    if (el) {
      const y = el.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo({ top: y, behavior: 'smooth' });
      setActiveKey(key);
    }
  };

  if (chapters.length === 0) {
    return null;
  }

  return (
    <div className="relative">
      {/* Mobile / Tablet Sticky Chronological Jump Strip */}
      {chapters.length > 1 && (
        <nav
          aria-label="时间轴快速跳转"
          className="sticky top-16 z-20 -mx-5 mb-8 overflow-x-auto border-b px-5 py-2.5 backdrop-blur-md sm:-mx-8 sm:px-8 lg:hidden"
          style={{
            backgroundColor: 'var(--backdrop)',
            borderColor: 'var(--border)',
          }}
        >
          <div className="flex items-center gap-2">
            {chapters.map((chapter) => {
              const isActive = chapter.key === activeKey;
              return (
                <button
                  key={chapter.key}
                  type="button"
                  onClick={() => scrollToChapter(chapter.key)}
                  className="font-mono-tech shrink-0 rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer"
                  style={{
                    borderColor: isActive ? 'var(--fg)' : 'var(--border)',
                    backgroundColor: isActive ? 'var(--fg)' : 'transparent',
                    color: isActive ? 'var(--bg)' : 'var(--fg-secondary)',
                  }}
                >
                  {chapter.year}.{String(chapter.month).padStart(2, '0')}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <div className="relative flex gap-12 xl:gap-16">
        {/* Main Chronological Spine & Exhibition Chapters */}
        <div className="min-w-0 flex-1">
          <div
            className="relative space-y-20 border-l pl-5 sm:space-y-28 sm:pl-10 lg:pl-14"
            style={{ borderColor: 'var(--border)' }}
          >
            {chapters.map((chapter, chapterIdx) => {
              const showYearHeading =
                chapterIdx === 0 || chapters[chapterIdx - 1].year !== chapter.year;

              return (
                <section
                  key={chapter.key}
                  data-chapter-key={chapter.key}
                  ref={(el) => {
                    if (el) sectionRefs.current.set(chapter.key, el);
                    else sectionRefs.current.delete(chapter.key);
                  }}
                  className="relative scroll-mt-24"
                >
                  {/* Precision Timeline Node Marker */}
                  <span
                    aria-hidden="true"
                    className="absolute top-3 -left-[25px] flex h-2.5 w-2.5 items-center justify-center rounded-full border transition-colors sm:-left-[45px] lg:-left-[61px]"
                    style={{
                      borderColor:
                        activeKey === chapter.key ? 'var(--accent)' : 'var(--border-strong)',
                      backgroundColor:
                        activeKey === chapter.key ? 'var(--accent)' : 'var(--bg)',
                    }}
                  />

                  {/* Chapter Date Header */}
                  <header className="mb-8 flex flex-wrap items-end justify-between gap-4 sm:mb-11">
                    <div>
                      {showYearHeading && (
                        <div
                          className="font-mono-tech mb-1 text-xs tracking-[0.26em]"
                          style={{ color: 'var(--accent)' }}
                        >
                          {chapter.year}
                        </div>
                      )}
                      <div className="flex items-baseline gap-3">
                        <h2 className="font-serif-editorial text-3xl font-normal tracking-[0.06em] sm:text-4xl">
                          {chapter.labelEn}
                        </h2>
                        <span
                          className="font-serif-editorial text-base tracking-[0.18em]"
                          style={{ color: 'var(--fg-secondary)' }}
                        >
                          {chapter.labelZh}
                        </span>
                      </div>
                    </div>

                    <div
                      className="font-mono-tech text-[11px] tracking-[0.18em] uppercase"
                      style={{ color: 'var(--fg-muted)' }}
                    >
                      {chapter.year}.{String(chapter.month).padStart(2, '0')} ·{' '}
                      {chapter.photos.length} {chapter.photos.length === 1 ? 'FRAME' : 'FRAMES'}
                    </div>
                  </header>

                  {/* Curated Editorial Layout for this Month */}
                  <ChapterGalleryGrid
                    chapter={chapter}
                    plateIndexMap={plateIndexMap}
                    onSelectPhoto={onSelectPhoto}
                  />
                </section>
              );
            })}
          </div>
        </div>

        {/* Desktop Precision Floating Timeline Scrubber */}
        {chapters.length > 1 && (
          <aside className="hidden w-36 shrink-0 lg:block" aria-label="时间轴导航标尺">
            <div className="sticky top-28">
              <div
                className="font-mono-tech mb-4 text-[10px] tracking-[0.22em] uppercase"
                style={{ color: 'var(--fg-muted)' }}
              >
                TIMELINE
              </div>
              <div
                className="relative space-y-1 border-l pl-4"
                style={{ borderColor: 'var(--border)' }}
              >
                {chapters.map((chapter, idx) => {
                  const isActive = chapter.key === activeKey;
                  const showYear = idx === 0 || chapters[idx - 1].year !== chapter.year;
                  return (
                    <div key={chapter.key}>
                      {showYear && (
                        <div
                          className="font-mono-tech pt-2 pb-1 text-[10px] font-medium tracking-[0.2em]"
                          style={{
                            color: isActive ? 'var(--accent)' : 'var(--fg-muted)',
                            paddingTop: idx === 0 ? 0 : '0.75rem',
                          }}
                        >
                          {chapter.year}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => scrollToChapter(chapter.key)}
                        className="group relative flex w-full items-center justify-between py-1 text-left transition-colors cursor-pointer"
                        style={{
                          color: isActive ? 'var(--fg)' : 'var(--fg-muted)',
                        }}
                      >
                        {/* Active Indicator Tick */}
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 -left-[17px] h-px -translate-y-1/2 transition-all duration-300"
                          style={{
                            width: isActive ? '12px' : '5px',
                            backgroundColor: isActive ? 'var(--accent)' : 'var(--border-strong)',
                          }}
                        />
                        <span
                          className={`font-mono-tech text-[11px] tracking-wider transition-transform ${
                            isActive ? 'translate-x-0.5 font-medium' : 'group-hover:translate-x-0.5'
                          }`}
                        >
                          {String(chapter.month).padStart(2, '0')} · {chapter.labelZh}
                        </span>
                        <span className="font-mono-tech text-[10px] opacity-55">
                          {chapter.photos.length}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function ChapterGalleryGrid({
  chapter,
  plateIndexMap,
  onSelectPhoto,
}: {
  chapter: TimelineChapter;
  plateIndexMap: Map<string, number>;
  onSelectPhoto: (photo: PhotoItem) => void;
}) {
  const { photos } = chapter;

  // Single photo: Museum hero presentation with generous breathing room
  if (photos.length === 1) {
    const p = photos[0];
    const isPortrait = p.aspectRatio < 0.95;
    return (
      <div className={isPortrait ? 'max-w-xl' : 'max-w-4xl'}>
        <PhotoFrame
          photo={p}
          plateNumber={plateIndexMap.get(p.id) || 1}
          onSelect={onSelectPhoto}
        />
      </div>
    );
  }

  // Two photos: Curated gallery wall diptych respecting orientation proportions
  if (photos.length === 2) {
    const [a, b] = photos;
    const aPortrait = a.aspectRatio < 0.95;
    const bPortrait = b.aspectRatio < 0.95;

    let gridClass = 'grid-cols-1 md:grid-cols-2';
    if (!aPortrait && bPortrait) {
      gridClass = 'grid-cols-1 md:grid-cols-[1.35fr_0.9fr]';
    } else if (aPortrait && !bPortrait) {
      gridClass = 'grid-cols-1 md:grid-cols-[0.9fr_1.35fr]';
    }

    return (
      <div className={`grid items-start gap-8 sm:gap-10 lg:gap-12 ${gridClass}`}>
        {photos.map((photo) => (
          <PhotoFrame
            key={photo.id}
            photo={photo}
            plateNumber={plateIndexMap.get(photo.id) || 1}
            onSelect={onSelectPhoto}
          />
        ))}
      </div>
    );
  }

  // 3+ photos: Editorial masonry-inspired rhythm where featured / wide prints breathe
  return (
    <div className="grid grid-cols-1 items-start gap-x-8 gap-y-12 md:grid-cols-12 lg:gap-x-10 lg:gap-y-14">
      {photos.map((photo, idx) => {
        const isWideFeature =
          (photo.featured && photo.aspectRatio >= 1.2) ||
          (idx === 0 && photo.aspectRatio >= 1.45 && photos.length % 2 === 1);

        const colSpan = isWideFeature
          ? 'md:col-span-12 lg:col-span-10'
          : photo.aspectRatio < 0.9
            ? 'md:col-span-6 lg:col-span-5'
            : 'md:col-span-6 lg:col-span-7';

        // Keep clean 12-col balance on standard pairs
        const balancedSpan = isWideFeature
          ? 'md:col-span-12'
          : idx % 2 === 0 && photos[idx + 1]
            ? photo.aspectRatio < 0.9 && photos[idx + 1].aspectRatio >= 1.1
              ? 'md:col-span-5'
              : photo.aspectRatio >= 1.1 && photos[idx + 1].aspectRatio < 0.9
                ? 'md:col-span-7'
                : 'md:col-span-6'
            : idx % 2 === 1 && photos[idx - 1]
              ? photo.aspectRatio < 0.9 && photos[idx - 1].aspectRatio >= 1.1
                ? 'md:col-span-5'
                : photo.aspectRatio >= 1.1 && photos[idx - 1].aspectRatio < 0.9
                  ? 'md:col-span-7'
                  : 'md:col-span-6'
              : colSpan;

        return (
          <div key={photo.id} className={balancedSpan}>
            <PhotoFrame
              photo={photo}
              plateNumber={plateIndexMap.get(photo.id) || 1}
              onSelect={onSelectPhoto}
            />
          </div>
        );
      })}
    </div>
  );
}
