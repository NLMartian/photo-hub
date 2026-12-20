import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUp, Lock, RotateCcw } from 'lucide-react';
import rawManifest from './data/photos.json';
import { siteConfig } from './config/site';
import type { PhotoItem, PhotoManifest } from './types/photo';
import { Header, type ThemeMode, type ViewMode } from './components/Header';
import { FilterBar, type FilterState } from './components/FilterBar';
import { TimelineView } from './components/TimelineView';
import { ArchiveGridView } from './components/ArchiveGridView';
import { Lightbox } from './components/Lightbox';
import { AboutModal, type GearSummaryItem } from './components/AboutModal';

const DevCaptionEditor = import.meta.env.DEV
  ? lazy(() => import('./components/CaptionEditor'))
  : null;

const AdminConsole = lazy(() => import('./components/AdminConsole'));

const manifest = rawManifest as PhotoManifest;

interface RemoteManifestResponse {
  enabled?: boolean;
  photos?: PhotoItem[];
  overrides?: Record<string, Partial<PhotoItem>>;
  deletedIds?: string[];
  hiddenTags?: string[];
}

function mergePhotos(staticPhotos: PhotoItem[], remote: RemoteManifestResponse | null): PhotoItem[] {
  if (!remote || !remote.enabled) return staticPhotos;

  const deletedSet = new Set(remote.deletedIds || []);
  const overrides = remote.overrides || {};
  const map = new Map<string, PhotoItem>();

  for (const p of staticPhotos) {
    if (deletedSet.has(p.id)) continue;
    const patch = overrides[p.id];
    if (patch) {
      const merged: PhotoItem = { ...p, ...patch };
      if (patch.caption === '') delete merged.caption;
      if (patch.location === '') delete merged.location;
      if (patch.series === '') delete merged.series;
      if (patch.featured === false) delete merged.featured;
      if (patch.hidden === false) delete merged.hidden;
      map.set(p.id, merged);
    } else {
      map.set(p.id, p);
    }
  }

  for (const rp of remote.photos || []) {
    if (!deletedSet.has(rp.id)) {
      map.set(rp.id, rp);
    }
  }

  return [...map.values()].sort(
    (a, b) => new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime()
  );
}

function isAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '/admin' || new URLSearchParams(window.location.search).get('admin') === '1';
}

const INITIAL_FILTERS: FilterState = {
  year: null,
  camera: null,
  series: null,
  query: '',
};

function getInitialTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (attr === 'dark' || attr === 'light') return attr;
  }
  return 'light';
}

function cleanLensLabel(lens: string, camera: string, model?: string): string {
  let clean = lens.trim();
  const prefixes = [camera, model].filter(Boolean) as string[];
  for (const prefix of prefixes) {
    if (clean.toLowerCase().startsWith(prefix.toLowerCase() + ' ')) {
      clean = clean.slice(prefix.length).trim();
    }
  }
  return clean;
}

const GENERIC_LENS_PATTERN = /^\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?\s*mm\s+f\/\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?$/i;

export default function App() {
  const [remoteManifest, setRemoteManifest] = useState<RemoteManifestResponse | null>(null);
  const allPhotos = useMemo(
    () => mergePhotos(manifest.photos, remoteManifest),
    [remoteManifest]
  );
  const hiddenTags = useMemo(
    () => remoteManifest?.hiddenTags || [],
    [remoteManifest]
  );
  const hiddenTagSet = useMemo(() => new Set(hiddenTags), [hiddenTags]);
  const publicPhotos = useMemo(
    () => allPhotos.filter((p) => !p.hidden && !p.tags.some((t) => hiddenTagSet.has(t))),
    [allPhotos, hiddenTagSet]
  );

  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [viewMode, setViewMode] = useState<ViewMode>('timeline');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState<boolean>(isAdminLocation);
  const [editorOpen, setEditorOpen] = useState<boolean>(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('edit') === '1';
  });
  const [editorTargetPath, setEditorTargetPath] = useState<string | null>(null);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const slug = new URLSearchParams(window.location.search).get('photo');
    if (!slug) return null;
    const found = manifest.photos.find((p) => p.slug === slug || p.id === slug);
    return found ? found.id : null;
  });

  const syncRemotePhotos = useCallback(async () => {
    try {
      const res = await fetch('/api/photos', { cache: 'no-store' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) return;
      const data = (await res.json()) as RemoteManifestResponse;
      setRemoteManifest(data);

      // If URL deep-linked to an R2-only public photo, activate it once loaded
      const slug = new URLSearchParams(window.location.search).get('photo');
      if (slug && data.photos?.length) {
        const remoteHiddenTags = new Set(data.hiddenTags || []);
        const match = data.photos.find(
          (p) =>
            !p.hidden &&
            !p.tags.some((t) => remoteHiddenTags.has(t)) &&
            (p.slug === slug || p.id === slug)
        );
        if (match) {
          setActivePhotoId((prev) => prev || match.id);
        }
      }
    } catch {
      // Pure static mode without Pages Functions — ignore silently
    }
  }, []);

  useEffect(() => {
    void syncRemotePhotos();
  }, [syncRemotePhotos]);

  useEffect(() => {
    const onPopState = () => {
      setAdminOpen(isAdminLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = siteConfig.title;
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('photo-hub-theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  // Extract filter facet options & dynamic EXIF gear summary
  const { years, cameras, seriesList, yearSpan, gear } = useMemo(() => {
    const yearSet = new Set<number>();
    const seriesSet = new Set<string>();
    const gearMap = new Map<string, { count: number; lenses: Map<string, number> }>();

    for (const p of publicPhotos) {
      yearSet.add(p.year);
      if (p.series) seriesSet.add(p.series);

      const cam = p.exif.camera;
      if (cam) {
        let entry = gearMap.get(cam);
        if (!entry) {
          entry = { count: 0, lenses: new Map() };
          gearMap.set(cam, entry);
        }
        entry.count++;
        if (p.exif.lens) {
          const lensLabel = cleanLensLabel(p.exif.lens, cam, p.exif.model);
          if (lensLabel) {
            entry.lenses.set(lensLabel, (entry.lenses.get(lensLabel) || 0) + 1);
          }
        }
      }
    }

    const sortedYears = [...yearSet].sort((a, b) => b - a);
    const span =
      sortedYears.length === 0
        ? '—'
        : sortedYears.length === 1
          ? String(sortedYears[0])
          : `${sortedYears[sortedYears.length - 1]}–${sortedYears[0]}`;

    const gearSummary: GearSummaryItem[] = [...gearMap.entries()]
      .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
      .map(([camera, info]) => {
        const sortedLenses = [...info.lenses.entries()]
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([lens]) => lens);
        const namedLenses = sortedLenses.filter((l) => !GENERIC_LENS_PATTERN.test(l));
        return {
          camera,
          count: info.count,
          lenses: namedLenses.length > 0 ? namedLenses : sortedLenses,
        };
      });

    return {
      years: sortedYears,
      cameras: gearSummary.map((g) => g.camera),
      seriesList: [...seriesSet].sort(),
      yearSpan: span,
      gear: gearSummary,
    };
  }, [publicPhotos]);

  const filteredPhotos = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return publicPhotos.filter((p) => {
      if (filters.year !== null && p.year !== filters.year) return false;
      if (filters.camera !== null && p.exif.camera !== filters.camera) return false;
      if (filters.series !== null && p.series !== filters.series) return false;
      if (q) {
        const haystack = [
          p.title,
          p.caption,
          p.location,
          p.series,
          p.exif.camera,
          p.exif.lens,
          ...p.tags,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [publicPhotos, filters]);

  const activeFilterCount =
    (filters.year !== null ? 1 : 0) +
    (filters.camera !== null ? 1 : 0) +
    (filters.series !== null ? 1 : 0) +
    (filters.query.trim() ? 1 : 0);

  const activeIndex = useMemo(() => {
    if (!activePhotoId) return -1;
    return filteredPhotos.findIndex((p) => p.id === activePhotoId);
  }, [activePhotoId, filteredPhotos]);

  // Sync ?photo=<slug>, /admin, and dev ?edit=1 in URL without polluting history
  useEffect(() => {
    const url = new URL(window.location.href);
    if (activeIndex >= 0) {
      url.searchParams.set('photo', filteredPhotos[activeIndex].slug);
    } else {
      url.searchParams.delete('photo');
    }
    if (import.meta.env.DEV && editorOpen) {
      url.searchParams.set('edit', '1');
    } else {
      url.searchParams.delete('edit');
    }
    if (adminOpen) {
      if (url.pathname.replace(/\/+$/, '') !== '/admin') {
        url.searchParams.set('admin', '1');
      }
    } else {
      url.searchParams.delete('admin');
      if (url.pathname.replace(/\/+$/, '') === '/admin') {
        url.pathname = '/';
      }
    }
    window.history.replaceState({}, '', url.toString());
  }, [activeIndex, filteredPhotos, editorOpen, adminOpen]);

  const handleSelectPhoto = (photo: PhotoItem) => {
    setActivePhotoId(photo.id);
  };

  const handleResetAll = () => {
    setFilters(INITIAL_FILTERS);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditorFor = (sourcePath: string | null = null) => {
    setActivePhotoId(null);
    setEditorTargetPath(sourcePath);
    setEditorOpen(true);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        filterOpen={filterOpen}
        onToggleFilter={() => setFilterOpen((v) => !v)}
        activeFilterCount={activeFilterCount}
        onOpenAbout={() => setAboutOpen(true)}
        onOpenEditor={import.meta.env.DEV ? () => openEditorFor(null) : undefined}
        onResetAll={handleResetAll}
      />

      <FilterBar
        open={filterOpen}
        filters={filters}
        years={years}
        cameras={cameras}
        seriesList={seriesList}
        totalCount={publicPhotos.length}
        filteredCount={filteredPhotos.length}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 pt-10 pb-24 sm:px-8 sm:pt-14 lg:px-12 lg:pt-16">
        {/* Minimalist Exhibition Masthead */}
        <section className="mb-14 flex flex-col justify-between gap-6 border-b pb-10 sm:mb-20 sm:pb-12 lg:flex-row lg:items-end">
          <div className="max-w-2xl space-y-3">
            <div
              className="font-mono-tech text-[11px] tracking-[0.22em] uppercase"
              style={{ color: 'var(--accent)' }}
            >
              CHRONOLOGICAL ARCHIVE · {yearSpan}
            </div>
            <h1 className="font-serif-editorial text-3xl leading-[1.28] font-normal tracking-wide sm:text-4xl lg:text-[2.65rem]">
              {siteConfig.statement}
            </h1>
            <p
              className="font-serif-editorial text-base italic tracking-wide sm:text-lg"
              style={{ color: 'var(--fg-muted)' }}
            >
              {siteConfig.statementEn}
            </p>
          </div>

          <div
            className="font-mono-tech flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] tracking-[0.16em] uppercase"
            style={{ color: 'var(--fg-muted)' }}
          >
            <span>{filteredPhotos.length} WORKS</span>
            <span style={{ color: 'var(--border-strong)' }}>/</span>
            <span>{cameras.length} CAMERAS</span>
            <span style={{ color: 'var(--border-strong)' }}>/</span>
            <span>EXIF VERIFIED</span>
          </div>
        </section>

        {/* Gallery Body */}
        {filteredPhotos.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <p className="font-serif-editorial text-2xl tracking-wide">
              {publicPhotos.length === 0 ? '档案馆尚无影像作品' : '当前筛选条件下暂无匹配照片'}
            </p>
            <p className="mt-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
              {publicPhotos.length === 0
                ? '将原图放入 photos/ 目录并运行 npm run photos:sync 即可自动生成展览。'
                : '可以尝试清除部分筛选条件以浏览全部时间轴作品。'}
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => setFilters(INITIAL_FILTERS)}
                className="mt-6 inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs transition-colors cursor-pointer"
                style={{
                  borderColor: 'var(--border-strong)',
                  color: 'var(--fg)',
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>重置所有筛选</span>
              </button>
            )}
          </div>
        ) : viewMode === 'timeline' ? (
          <TimelineView photos={filteredPhotos} onSelectPhoto={handleSelectPhoto} />
        ) : (
          <ArchiveGridView photos={filteredPhotos} onSelectPhoto={handleSelectPhoto} />
        )}
      </main>

      {/* Minimal Archival Footer */}
      <footer
        className="border-t py-8 transition-colors"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-4 px-5 text-xs sm:flex-row sm:px-8 lg:px-12">
          <div className="flex items-center gap-4">
            <div
              className="font-mono-tech text-[11px] tracking-wider"
              style={{ color: 'var(--fg-muted)' }}
            >
              {siteConfig.copyright}
            </div>
            <button
              type="button"
              onClick={() => {
                setActivePhotoId(null);
                setAdminOpen(true);
              }}
              className="font-mono-tech inline-flex items-center gap-1 text-[10px] tracking-[0.14em] uppercase opacity-55 transition-opacity hover:opacity-100 cursor-pointer"
              style={{ color: 'var(--fg-muted)' }}
              title="管理后台（上传照片至 R2）"
            >
              <Lock className="h-3 w-3" strokeWidth={1.6} />
              <span>ADMIN</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="font-mono-tech inline-flex items-center gap-1.5 text-[11px] tracking-[0.16em] uppercase transition-opacity hover:opacity-70 cursor-pointer"
            style={{ color: 'var(--fg-secondary)' }}
          >
            <span>TOP</span>
            <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
        </div>
      </footer>

      {/* Museum Lightbox & EXIF Inspector */}
      {activeIndex >= 0 && (
        <Lightbox
          photos={filteredPhotos}
          activeIndex={activeIndex}
          onClose={() => setActivePhotoId(null)}
          onNavigate={(nextIdx) => {
            const target = filteredPhotos[nextIdx];
            if (target) setActivePhotoId(target.id);
          }}
          onEditPhoto={
            import.meta.env.DEV ? (photo) => openEditorFor(photo.sourcePath) : undefined
          }
        />
      )}

      {/* Local Dev-Only Visual Caption Editor (never included in production build) */}
      {DevCaptionEditor && editorOpen && (
        <Suspense fallback={null}>
          <DevCaptionEditor
            photos={allPhotos}
            initialSourcePath={editorTargetPath}
            onClose={() => {
              setEditorOpen(false);
              setEditorTargetPath(null);
            }}
          />
        </Suspense>
      )}

      {/* Password-Protected R2 Admin Console (Lazy-Loaded) */}
      {adminOpen && (
        <Suspense fallback={null}>
          <AdminConsole
            photos={allPhotos}
            hiddenTags={hiddenTags}
            onClose={() => setAdminOpen(false)}
            onSyncRemote={syncRemotePhotos}
          />
        </Suspense>
      )}

      {/* Colophon / About Modal */}
      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        stats={{
          total: publicPhotos.length,
          yearSpan,
          cameraCount: cameras.length,
          storageMode: remoteManifest?.enabled ? 'r2' : manifest.storageMode,
        }}
        gear={gear}
        onSelectCamera={(camera) => {
          setFilters((prev) => ({ ...prev, camera }));
          setFilterOpen(true);
          setAboutOpen(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}
