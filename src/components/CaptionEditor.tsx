import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { PhotoItem } from '../types/photo';
import {
  formatExifInline,
  formatFullTimestamp,
  formatGpsCoords,
  formatShortDate,
} from '../utils/format';

export interface CaptionEntry {
  title?: string;
  caption?: string;
  location?: string;
  series?: string;
  tags?: string[];
  featured?: boolean;
  dateTaken?: string;
}

type StatusFilter = 'all' | 'todo' | 'done';

const SESSION_KEY_SELECTED = 'photo-hub-editor-selected-path';
const SESSION_KEY_STATUS = 'photo-hub-editor-status';
const SESSION_KEY_FOLDER = 'photo-hub-editor-folder';

interface CaptionEditorProps {
  photos: PhotoItem[];
  initialSourcePath?: string | null;
  onClose: () => void;
}

interface FormState {
  title: string;
  caption: string;
  location: string;
  series: string;
  tagsText: string;
  featured: boolean;
  dateTaken: string;
}

function entryToForm(entry: CaptionEntry | undefined): FormState {
  return {
    title: entry?.title || '',
    caption: entry?.caption || '',
    location: entry?.location || '',
    series: entry?.series || '',
    tagsText: Array.isArray(entry?.tags) ? entry.tags.join(', ') : '',
    featured: Boolean(entry?.featured),
    dateTaken: entry?.dateTaken || '',
  };
}

function parseTags(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[,，、#]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    ),
  ];
}

function hasCustomCaption(entry: CaptionEntry | undefined): boolean {
  if (!entry) return false;
  return Boolean(
    entry.title ||
      entry.caption ||
      entry.location ||
      entry.series ||
      (entry.tags && entry.tags.length > 0) ||
      entry.featured ||
      entry.dateTaken
  );
}

export default function CaptionEditor({
  photos,
  initialSourcePath,
  onClose,
}: CaptionEditorProps) {
  const [captionsMap, setCaptionsMap] = useState<Record<string, CaptionEntry>>({});
  const [loadingMap, setLoadingMap] = useState(true);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_KEY_STATUS);
      if (saved === 'all' || saved === 'todo' || saved === 'done') return saved;
    } catch {
      // ignore
    }
    return 'all';
  });

  const [folderFilter, setFolderFilter] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY_FOLDER) || 'all';
    } catch {
      return 'all';
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string>(() => {
    if (initialSourcePath) return initialSourcePath;
    try {
      const saved = sessionStorage.getItem(SESSION_KEY_SELECTED);
      if (saved && photos.some((p) => p.sourcePath === saved)) return saved;
    } catch {
      // ignore
    }
    return photos[0]?.sourcePath || '';
  });

  const [form, setForm] = useState<FormState>(() => entryToForm(undefined));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const listRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Lock page scroll behind modal
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Load current photos/captions.json from Vite dev server
  useEffect(() => {
    let active = true;
    fetch('/__api/captions')
      .then((r) => r.json())
      .then((data: Record<string, CaptionEntry>) => {
        if (!active) return;
        setCaptionsMap(data || {});
        setLoadingMap(false);
      })
      .catch(() => {
        if (active) setLoadingMap(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist editor selection across Vite HMR reloads
  useEffect(() => {
    try {
      if (selectedPath) sessionStorage.setItem(SESSION_KEY_SELECTED, selectedPath);
      sessionStorage.setItem(SESSION_KEY_STATUS, statusFilter);
      sessionStorage.setItem(SESSION_KEY_FOLDER, folderFilter);
    } catch {
      // ignore
    }
  }, [selectedPath, statusFilter, folderFilter]);

  const getEntryForPhoto = useCallback(
    (photo: PhotoItem): CaptionEntry | undefined => {
      const base = photo.sourcePath.split('/').pop() || photo.sourcePath;
      return captionsMap[photo.sourcePath] || captionsMap[base];
    },
    [captionsMap]
  );

  // Extract folders, quick-pick locations, series, and tags
  const { folders, suggestedLocations, suggestedSeries, suggestedTags, doneCount } = useMemo(() => {
    const folderSet = new Set<string>();
    const locMap = new Map<string, number>();
    const seriesMap = new Map<string, number>();
    const tagMap = new Map<string, number>();
    let done = 0;

    for (const p of photos) {
      const folder = p.sourcePath.includes('/') ? p.sourcePath.split('/')[0] : '(根目录)';
      folderSet.add(folder);
      const entry = getEntryForPhoto(p);
      if (hasCustomCaption(entry)) done++;
      if (entry?.location) locMap.set(entry.location, (locMap.get(entry.location) || 0) + 1);
      if (entry?.series) seriesMap.set(entry.series, (seriesMap.get(entry.series) || 0) + 1);
      if (entry?.tags) {
        for (const t of entry.tags) tagMap.set(t, (tagMap.get(t) || 0) + 1);
      }
    }

    const topKeys = (m: Map<string, number>, limit: number) =>
      [...m.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([k]) => k);

    return {
      folders: [...folderSet].sort(),
      suggestedLocations: topKeys(locMap, 8),
      suggestedSeries: topKeys(seriesMap, 8),
      suggestedTags: topKeys(tagMap, 12),
      doneCount: done,
    };
  }, [photos, getEntryForPhoto]);

  const visiblePhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return photos.filter((p) => {
      const folder = p.sourcePath.includes('/') ? p.sourcePath.split('/')[0] : '(根目录)';
      if (folderFilter !== 'all' && folder !== folderFilter) return false;
      const isDone = hasCustomCaption(getEntryForPhoto(p));
      if (statusFilter === 'done' && !isDone) return false;
      if (statusFilter === 'todo' && isDone) return false;
      if (q) {
        const entry = getEntryForPhoto(p);
        const hay = [
          p.sourcePath,
          p.title,
          entry?.title,
          entry?.caption,
          entry?.location,
          entry?.series,
          ...(entry?.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [photos, folderFilter, statusFilter, searchQuery, getEntryForPhoto]);

  const activePhoto = useMemo(() => {
    return (
      photos.find((p) => p.sourcePath === selectedPath) ||
      visiblePhotos[0] ||
      photos[0] ||
      null
    );
  }, [photos, visiblePhotos, selectedPath]);

  const activeVisibleIdx = useMemo(() => {
    if (!activePhoto) return -1;
    return visiblePhotos.findIndex((p) => p.sourcePath === activePhoto.sourcePath);
  }, [activePhoto, visiblePhotos]);

  // Sync form state whenever selected photo or captionsMap loads
  useEffect(() => {
    if (!activePhoto || loadingMap) return;
    setForm(entryToForm(getEntryForPhoto(activePhoto)));
    setDirty(false);
  }, [activePhoto?.sourcePath, loadingMap]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll thumbnail list to active photo
  useEffect(() => {
    if (!activePhoto) return;
    const el = listRefs.current.get(activePhoto.sourcePath);
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activePhoto?.sourcePath]);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 2200);
  }, []);

  const persistEntry = useCallback(
    async (targetPhoto: PhotoItem, payload: CaptionEntry, advanceNext: boolean) => {
      setSaving(true);
      try {
        // Compute next photo BEFORE saving so sessionStorage persists the target across Vite HMR
        let nextPath: string | null = null;
        if (advanceNext && visiblePhotos.length > 0) {
          const curIdx = visiblePhotos.findIndex((p) => p.sourcePath === targetPhoto.sourcePath);
          if (curIdx >= 0 && curIdx < visiblePhotos.length - 1) {
            nextPath = visiblePhotos[curIdx + 1].sourcePath;
          }
        }
        if (nextPath) {
          try {
            sessionStorage.setItem(SESSION_KEY_SELECTED, nextPath);
          } catch {
            // ignore
          }
        }

        const res = await fetch('/__api/captions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourcePath: targetPhoto.sourcePath, data: payload }),
        });

        const result = await res.json();
        if (!res.ok || !result.ok) {
          throw new Error(result.error || '保存失败');
        }

        setCaptionsMap((prev) => {
          const next = { ...prev };
          const base = targetPhoto.sourcePath.split('/').pop() || targetPhoto.sourcePath;
          if (base !== targetPhoto.sourcePath) delete next[base];
          if (result.entry && Object.keys(result.entry).length > 0) {
            next[targetPhoto.sourcePath] = result.entry;
          } else {
            delete next[targetPhoto.sourcePath];
          }
          return next;
        });

        setDirty(false);
        showToast('ok', advanceNext && nextPath ? '已保存并切换下一张' : '已写入 photos/captions.json');

        if (nextPath) {
          setSelectedPath(nextPath);
        }
      } catch (err) {
        showToast('err', err instanceof Error ? err.message : '保存失败');
      } finally {
        setSaving(false);
      }
    },
    [visiblePhotos, showToast]
  );

  const handleSave = useCallback(
    (advanceNext = false) => {
      if (!activePhoto || saving) return;
      const payload: CaptionEntry = {
        title: form.title.trim() || undefined,
        caption: form.caption.trim() || undefined,
        location: form.location.trim() || undefined,
        series: form.series.trim() || undefined,
        tags: parseTags(form.tagsText),
        featured: form.featured || undefined,
        dateTaken: form.dateTaken.trim() || undefined,
      };
      void persistEntry(activePhoto, payload, advanceNext);
    },
    [activePhoto, form, saving, persistEntry]
  );

  const handleClearEntry = () => {
    if (!activePhoto || saving) return;
    setForm(entryToForm(undefined));
    void persistEntry(activePhoto, {}, false);
  };

  const goRelative = useCallback(
    (delta: number) => {
      if (visiblePhotos.length === 0) return;
      const nextIdx = Math.max(0, Math.min(visiblePhotos.length - 1, activeVisibleIdx + delta));
      const target = visiblePhotos[nextIdx];
      if (target) setSelectedPath(target.sourcePath);
    },
    [visiblePhotos, activeVisibleIdx]
  );

  // Keyboard shortcuts: Cmd/Ctrl+S save, Cmd/Ctrl+Enter save & next, Esc close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave(false);
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSave(true);
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave, onClose]);

  const toggleSuggestedTag = (tag: string) => {
    const current = parseTags(form.tagsText);
    const next = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag];
    setForm((prev) => ({ ...prev, tagsText: next.join(', ') }));
    setDirty(true);
  };

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const currentFolder = activePhoto?.sourcePath.includes('/')
    ? activePhoto.sourcePath.split('/')[0]
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col"
      style={{ backgroundColor: 'var(--bg)', color: 'var(--fg)' }}
      role="dialog"
      aria-modal="true"
      aria-label="可视化照片文案编辑器"
    >
      {/* Top Bar */}
      <header
        className="flex h-14 shrink-0 items-center justify-between gap-4 border-b px-4 sm:px-6"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="font-mono-tech rounded-full px-2 py-0.5 text-[10px] tracking-[0.14em] uppercase"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            LOCAL EDITOR
          </span>
          <h2 className="font-serif-editorial truncate text-lg font-medium tracking-wide">
            看图写文案
          </h2>
          <span
            className="font-mono-tech hidden text-xs sm:inline"
            style={{ color: 'var(--fg-muted)' }}
          >
            已填写 {doneCount} / {photos.length}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {toast && (
            <span
              className="font-mono-tech flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
              style={{
                backgroundColor:
                  toast.type === 'ok' ? 'var(--accent-soft)' : 'rgba(220, 38, 38, 0.14)',
                color: toast.type === 'ok' ? 'var(--accent)' : '#dc2626',
              }}
            >
              {toast.type === 'ok' && <Check className="h-3 w-3" />}
              <span>{toast.text}</span>
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition-opacity hover:opacity-75 cursor-pointer"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--fg)' }}
          >
            <X className="h-3.5 w-3.5" />
            <span>返回展览</span>
          </button>
        </div>
      </header>

      {/* Main 3-Pane Studio Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Sidebar: Thumbnail Picker */}
        <aside
          className="flex max-h-[26vh] w-full shrink-0 flex-col border-b lg:max-h-none lg:w-72 lg:border-r lg:border-b-0 xl:w-80"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border)',
          }}
        >
          {/* List Filters */}
          <div className="space-y-2.5 border-b p-3" style={{ borderColor: 'var(--border)' }}>
            <div
              className="flex items-center gap-2 rounded-full border px-3 py-1.5"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
            >
              <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--fg-muted)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜文件名、标题、地点…"
                className="w-full bg-transparent text-xs focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    ['all', '全部'],
                    ['todo', '未填'],
                    ['done', '已填'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className="rounded-full px-2.5 py-0.5 text-[11px] transition-colors cursor-pointer"
                    style={{
                      backgroundColor: statusFilter === key ? 'var(--fg)' : 'transparent',
                      color: statusFilter === key ? 'var(--bg)' : 'var(--fg-secondary)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {folders.length > 1 && (
                <select
                  value={folderFilter}
                  onChange={(e) => setFolderFilter(e.target.value)}
                  className="font-mono-tech max-w-[110px] truncate rounded border px-1.5 py-0.5 text-[11px] focus:outline-none"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: 'var(--bg)',
                    color: 'var(--fg-secondary)',
                  }}
                  aria-label="按目录筛选"
                >
                  <option value="all">全部目录</option>
                  {folders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Scrollable Thumbnails */}
          <div className="flex-1 overflow-y-auto p-2">
            {visiblePhotos.length === 0 ? (
              <div
                className="py-10 text-center text-xs"
                style={{ color: 'var(--fg-muted)' }}
              >
                当前筛选下没有照片
              </div>
            ) : (
              <div className="space-y-1">
                {visiblePhotos.map((photo) => {
                  const isSelected = activePhoto?.sourcePath === photo.sourcePath;
                  const entry = getEntryForPhoto(photo);
                  const isDone = hasCustomCaption(entry);
                  return (
                    <button
                      key={photo.sourcePath}
                      ref={(el) => {
                        if (el) listRefs.current.set(photo.sourcePath, el);
                        else listRefs.current.delete(photo.sourcePath);
                      }}
                      type="button"
                      onClick={() => setSelectedPath(photo.sourcePath)}
                      className="flex w-full items-center gap-3 rounded-sm border p-1.5 text-left transition-colors cursor-pointer"
                      style={{
                        borderColor: isSelected ? 'var(--accent)' : 'transparent',
                        backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                      }}
                    >
                      <div
                        className="relative h-12 w-12 shrink-0 overflow-hidden rounded-sm"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <img
                          src={photo.assets.thumb}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                        {isDone && (
                          <span
                            className="absolute right-0.5 bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full"
                            style={{ backgroundColor: 'var(--accent)', color: '#FDFCF9' }}
                            title="已填写文案"
                          >
                            <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">
                          {entry?.title || photo.title}
                        </div>
                        <div
                          className="font-mono-tech mt-0.5 truncate text-[10px]"
                          style={{ color: 'var(--fg-muted)' }}
                        >
                          {formatShortDate(photo)} · {photo.sourcePath}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Center Stage: Live Photo Preview + EXIF Reference */}
        {activePhoto ? (
          <>
            <div
              className="relative flex min-h-[260px] flex-1 flex-col items-center justify-center overflow-hidden p-4 sm:p-8"
              style={{ backgroundColor: '#0E0E0F', color: '#F2EFE9' }}
            >
              <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
                <img
                  key={activePhoto.id}
                  src={activePhoto.assets.medium}
                  alt={activePhoto.title}
                  className="max-h-[42vh] max-w-full object-contain lg:max-h-[calc(100vh-12rem)]"
                  style={{ boxShadow: '0 20px 56px -18px rgba(0,0,0,0.75)' }}
                />
              </div>

              {/* Photo EXIF & Location Reference Strip */}
              <div
                className="mt-4 flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px]"
                style={{
                  borderColor: 'rgba(242,239,233,0.12)',
                  color: 'rgba(242,239,233,0.68)',
                }}
              >
                <div className="font-mono-tech flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>{formatFullTimestamp(activePhoto.dateTaken)}</span>
                  {activePhoto.exif.camera && <span>{activePhoto.exif.camera}</span>}
                  {formatExifInline(activePhoto.exif) && (
                    <span>{formatExifInline(activePhoto.exif)}</span>
                  )}
                </div>

                {activePhoto.exif.gps && (
                  <a
                    href={`https://www.google.com/maps?q=${activePhoto.exif.gps.latitude},${activePhoto.exif.gps.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono-tech inline-flex items-center gap-1 underline-offset-4 hover:underline"
                    style={{ color: '#C49A6C' }}
                    title="在地图上查看拍摄位置以确认地点"
                  >
                    <MapPin className="h-3 w-3" />
                    <span>
                      {formatGpsCoords(
                        activePhoto.exif.gps.latitude,
                        activePhoto.exif.gps.longitude
                      )}
                    </span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

            {/* Right Panel: Editorial Metadata Form */}
            <section
              className="flex w-full shrink-0 flex-col border-t lg:w-[390px] lg:border-t-0 lg:border-l xl:w-[420px]"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border)',
              }}
            >
              {/* Subheader with Prev / Next */}
              <div
                className="flex items-center justify-between border-b px-5 py-3"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="min-w-0">
                  <div
                    className="font-mono-tech truncate text-[11px]"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    {activePhoto.sourcePath}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => goRelative(-1)}
                    disabled={activeVisibleIdx <= 0}
                    className="flex h-7 w-7 items-center justify-center rounded-full border disabled:opacity-30 cursor-pointer"
                    style={{ borderColor: 'var(--border)' }}
                    title="上一张"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span
                    className="font-mono-tech px-1.5 text-[11px]"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    {activeVisibleIdx >= 0 ? activeVisibleIdx + 1 : '—'}/{visiblePhotos.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => goRelative(1)}
                    disabled={activeVisibleIdx < 0 || activeVisibleIdx >= visiblePhotos.length - 1}
                    className="flex h-7 w-7 items-center justify-center rounded-full border disabled:opacity-30 cursor-pointer"
                    style={{ borderColor: 'var(--border)' }}
                    title="下一张"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Form Fields */}
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                <Field label="标题 (title)">
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => updateField('title', e.target.value)}
                    placeholder={`留空默认：${activePhoto.title}`}
                    className="w-full rounded-sm border px-3 py-2 text-sm focus:outline-none"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  />
                </Field>

                <Field label="描述 / 拍摄故事 (caption)">
                  <textarea
                    rows={4}
                    value={form.caption}
                    onChange={(e) => updateField('caption', e.target.value)}
                    placeholder="记录当时的光线、情绪或背后的故事…"
                    className="w-full resize-y rounded-sm border px-3 py-2 text-sm leading-relaxed focus:outline-none"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  />
                </Field>

                <Field label="拍摄地点 (location)">
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => updateField('location', e.target.value)}
                    placeholder="例如：青海 · 茶卡盐湖"
                    className="w-full rounded-sm border px-3 py-2 text-sm focus:outline-none"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  />
                  {suggestedLocations.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {suggestedLocations.map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => updateField('location', loc)}
                          className="rounded-full border px-2 py-0.5 text-[10px] transition-colors cursor-pointer"
                          style={{
                            borderColor:
                              form.location === loc ? 'var(--accent)' : 'var(--border)',
                            color:
                              form.location === loc ? 'var(--accent)' : 'var(--fg-muted)',
                          }}
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                  )}
                </Field>

                <Field label="系列归类 (series)">
                  <input
                    type="text"
                    value={form.series}
                    onChange={(e) => updateField('series', e.target.value)}
                    placeholder={currentFolder ? `留空默认目录名：${currentFolder}` : '可选系列名'}
                    className="w-full rounded-sm border px-3 py-2 text-sm focus:outline-none"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  />
                  {suggestedSeries.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {suggestedSeries.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => updateField('series', s)}
                          className="rounded-full border px-2 py-0.5 text-[10px] transition-colors cursor-pointer"
                          style={{
                            borderColor: form.series === s ? 'var(--accent)' : 'var(--border)',
                            color: form.series === s ? 'var(--accent)' : 'var(--fg-muted)',
                          }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </Field>

                <Field label="标签 (tags，用逗号分隔)">
                  <input
                    type="text"
                    value={form.tagsText}
                    onChange={(e) => updateField('tagsText', e.target.value)}
                    placeholder="例如：风光, 日落, 胶片感"
                    className="w-full rounded-sm border px-3 py-2 text-sm focus:outline-none"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  />
                  {suggestedTags.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {suggestedTags.map((tag) => {
                        const active = parseTags(form.tagsText).includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleSuggestedTag(tag)}
                            className="rounded-full border px-2 py-0.5 text-[10px] transition-colors cursor-pointer"
                            style={{
                              borderColor: active ? 'var(--accent)' : 'var(--border)',
                              backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                              color: active ? 'var(--accent)' : 'var(--fg-muted)',
                            }}
                          >
                            #{tag}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Field>

                {/* Featured Toggle */}
                <label className="flex items-center justify-between gap-3 rounded-sm border px-3 py-2.5 cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    <div>
                      <div className="text-xs font-medium">精选大图展示 (featured)</div>
                      <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                        横图在该月时间轴中优先以通栏大图呈现
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) => updateField('featured', e.target.checked)}
                    className="h-4 w-4 accent-[#8b5e3c]"
                  />
                </label>

                <Field label="覆盖拍摄时间 (可选，修正错误 EXIF 时间)">
                  <input
                    type="text"
                    value={form.dateTaken}
                    onChange={(e) => updateField('dateTaken', e.target.value)}
                    placeholder={`留空使用 EXIF：${activePhoto.dateTaken}`}
                    className="font-mono-tech w-full rounded-sm border px-3 py-2 text-xs focus:outline-none"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  />
                </Field>
              </div>

              {/* Sticky Footer Actions */}
              <div
                className="flex items-center justify-between gap-2 border-t px-5 py-3.5"
                style={{ borderColor: 'var(--border)' }}
              >
                <button
                  type="button"
                  onClick={handleClearEntry}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs transition-opacity hover:opacity-75 disabled:opacity-40 cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                  title="清空该照片在 captions.json 中的自定义条目"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>重置</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSave(false)}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs transition-opacity hover:opacity-80 disabled:opacity-40 cursor-pointer"
                    style={{
                      borderColor: dirty ? 'var(--accent)' : 'var(--border-strong)',
                      color: dirty ? 'var(--accent)' : 'var(--fg)',
                    }}
                    title="保存 (⌘S / Ctrl+S)"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>保存</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSave(true)}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--fg)',
                      color: 'var(--bg)',
                    }}
                    title="保存并切下一张 (⌘Enter / Ctrl+Enter)"
                  >
                    <span>保存并下一张</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label
        className="font-mono-tech block text-[10px] tracking-[0.14em] uppercase"
        style={{ color: 'var(--fg-muted)' }}
      >
        {label}
      </label>
      {children}
    </div>
  );
}
