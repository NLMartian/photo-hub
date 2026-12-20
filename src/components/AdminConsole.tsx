import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  CloudUpload,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  PenLine,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { PhotoItem } from '../types/photo';
import { siteConfig } from '../config/site';
import {
  formatExifInline,
  formatFileSize,
  formatFullTimestamp,
  formatGpsCoords,
  formatShortDate,
} from '../utils/format';
import {
  processPhotoInBrowser,
  type ProcessedPhotoPayload,
} from '../utils/browserPhotoProcessor';

interface AdminConsoleProps {
  photos: PhotoItem[];
  hiddenTags: string[];
  onClose: () => void;
  onSyncRemote: () => Promise<void>;
}

interface SessionStatus {
  loading: boolean;
  authenticated: boolean;
  configured: boolean;
  hasBucket: boolean;
  hasPublicUrl: boolean;
  apiUnavailable: boolean;
}

interface UploadQueueItem {
  localId: string;
  fileName: string;
  status: 'processing' | 'ready' | 'uploading' | 'done' | 'error';
  error?: string;
  processed?: ProcessedPhotoPayload;
  title: string;
  caption: string;
  location: string;
  series: string;
  tagsText: string;
  featured: boolean;
}

interface EditDraft {
  id: string;
  title: string;
  caption: string;
  location: string;
  series: string;
  tagsText: string;
  featured: boolean;
  hidden: boolean;
  dateTaken: string;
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

export default function AdminConsole({
  photos,
  hiddenTags,
  onClose,
  onSyncRemote,
}: AdminConsoleProps) {
  const [session, setSession] = useState<SessionStatus>({
    loading: true,
    authenticated: false,
    configured: true,
    hasBucket: true,
    hasPublicUrl: false,
    apiUnavailable: false,
  });

  // Login form state
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Studio tab state
  const [tab, setTab] = useState<'upload' | 'manage'>('upload');
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [batchSeries, setBatchSeries] = useState('');
  const [batchLocation, setBatchLocation] = useState('');
  const [batchTags, setBatchTags] = useState('');
  const [uploadingAll, setUploadingAll] = useState(false);

  // Manage tab state
  const [manageQuery, setManageQuery] = useState('');
  const [manageSource, setManageSource] = useState<'all' | 'r2' | 'static'>('all');
  const [manageVisibility, setManageVisibility] = useState<'all' | 'visible' | 'hidden'>('all');
  const [editing, setEditing] = useState<EditDraft | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [togglingHiddenId, setTogglingHiddenId] = useState<string | null>(null);
  const [togglingTag, setTogglingTag] = useState<string | null>(null);
  const [newHiddenTag, setNewHiddenTag] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 2800);
  }, []);

  // Lock body scroll
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Revoke preview object URLs on unmount
  const queueRef = useRef<UploadQueueItem[]>([]);
  queueRef.current = queue;
  useEffect(() => {
    return () => {
      for (const item of queueRef.current) {
        if (item.processed?.previewUrl) {
          URL.revokeObjectURL(item.processed.previewUrl);
        }
      }
    };
  }, []);

  // Check auth session
  const fetchSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        setSession({
          loading: false,
          authenticated: false,
          configured: false,
          hasBucket: false,
          hasPublicUrl: false,
          apiUnavailable: true,
        });
        return;
      }
      const data = await res.json();
      setSession({
        loading: false,
        authenticated: Boolean(data.authenticated),
        configured: Boolean(data.configured),
        hasBucket: Boolean(data.hasBucket),
        hasPublicUrl: Boolean(data.hasPublicUrl),
        apiUnavailable: false,
      });
    } catch {
      setSession({
        loading: false,
        authenticated: false,
        configured: false,
        hasBucket: false,
        hasPublicUrl: false,
        apiUnavailable: true,
      });
    }
  }, []);

  useEffect(() => {
    void fetchSession();
  }, [fetchSession]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || loginBusy) return;
    setLoginBusy(true);
    setLoginError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || '登录失败，请检查后台密码');
        return;
      }
      setPassword('');
      await fetchSession();
      await onSyncRemote();
    } catch {
      setLoginError('无法连接到后台认证服务');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setSession((prev) => ({ ...prev, authenticated: false }));
    await onSyncRemote();
  };

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|heic|heif)$/i.test(f.name)
      );
      if (files.length === 0) {
        showToast('err', '未检测到受支持的图片文件');
        return;
      }

      const newItems: UploadQueueItem[] = files.map((file) => ({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fileName: file.name,
        status: 'processing',
        title: '',
        caption: '',
        location: batchLocation.trim(),
        series: batchSeries.trim(),
        tagsText: batchTags.trim(),
        featured: false,
      }));

      setQueue((prev) => [...newItems, ...prev]);

      // Process images in browser sequentially to keep memory usage steady on large batches
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const localId = newItems[i].localId;
        try {
          const processed = await processPhotoInBrowser(file);
          setQueue((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    status: 'ready',
                    processed,
                    title: item.title || processed.defaultTitle,
                  }
                : item
            )
          );
        } catch (err) {
          setQueue((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    status: 'error',
                    error: err instanceof Error ? err.message : '浏览器解码图片失败',
                  }
                : item
            )
          );
        }
      }
    },
    [batchLocation, batchSeries, batchTags, showToast]
  );

  const updateQueueItem = (
    localId: string,
    patch: Partial<Pick<UploadQueueItem, 'title' | 'caption' | 'location' | 'series' | 'tagsText' | 'featured'>>
  ) => {
    setQueue((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  };

  const removeQueueItem = (localId: string) => {
    setQueue((prev) => {
      const target = prev.find((i) => i.localId === localId);
      if (target?.processed?.previewUrl) {
        URL.revokeObjectURL(target.processed.previewUrl);
      }
      return prev.filter((i) => i.localId !== localId);
    });
  };

  const applyBatchMetaToReady = () => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.status !== 'ready' && item.status !== 'error') return item;
        return {
          ...item,
          ...(batchSeries.trim() ? { series: batchSeries.trim() } : {}),
          ...(batchLocation.trim() ? { location: batchLocation.trim() } : {}),
          ...(batchTags.trim() ? { tagsText: batchTags.trim() } : {}),
        };
      })
    );
    showToast('ok', '已批量应用到待上传队列');
  };

  const uploadSingleItem = async (item: UploadQueueItem): Promise<boolean> => {
    if (!item.processed) return false;
    setQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId ? { ...q, status: 'uploading', error: undefined } : q
      )
    );

    try {
      const { processed } = item;
      const formData = new FormData();
      const meta = {
        id: processed.id,
        slug: processed.slug,
        title: item.title.trim() || processed.defaultTitle,
        caption: item.caption.trim() || undefined,
        location: item.location.trim() || undefined,
        series: item.series.trim() || undefined,
        tags: parseTags(item.tagsText),
        featured: item.featured || undefined,
        dateTaken: processed.dateTaken,
        width: processed.width,
        height: processed.height,
        format: processed.format,
        palette: processed.palette,
        histogram: processed.histogram,
        exif: processed.exif,
        assets: { lqip: processed.lqip },
      };

      formData.append('meta', JSON.stringify(meta));
      formData.append('thumb', processed.renditions.thumb, `${processed.id}-thumb.webp`);
      formData.append('medium', processed.renditions.medium, `${processed.id}-medium.webp`);
      formData.append('full', processed.renditions.full, `${processed.id}-full.webp`);

      const res = await fetch('/api/admin/photos', {
        method: 'POST',
        body: formData,
      });

      const result = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setSession((prev) => ({ ...prev, authenticated: false }));
        throw new Error('登录已过期，请重新输入密码');
      }
      if (!res.ok || !result.ok) {
        throw new Error(result.error || `上传失败 (${res.status})`);
      }

      setQueue((prev) =>
        prev.map((q) => (q.localId === item.localId ? { ...q, status: 'done' } : q))
      );
      return true;
    } catch (err) {
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                status: 'error',
                error: err instanceof Error ? err.message : '上传失败',
              }
            : q
        )
      );
      return false;
    }
  };

  const handleUploadAll = async () => {
    const targets = queue.filter((i) => i.status === 'ready' || (i.status === 'error' && i.processed));
    if (targets.length === 0 || uploadingAll) return;

    setUploadingAll(true);
    let okCount = 0;

    // Upload sequentially so manifest/photos.json writes stay strictly ordered without races
    for (const item of targets) {
      const ok = await uploadSingleItem(item);
      if (ok) okCount++;
    }

    setUploadingAll(false);
    if (okCount > 0) {
      await onSyncRemote();
      showToast('ok', `成功上传 ${okCount} 张照片至 R2 并已上线`);
    }
  };

  const readyCount = queue.filter((i) => i.status === 'ready' || (i.status === 'error' && i.processed)).length;

  const hiddenTagSet = useMemo(() => new Set(hiddenTags), [hiddenTags]);

  const tagEntries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of photos) {
      for (const t of p.tags) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    for (const t of hiddenTags) {
      if (!counts.has(t)) counts.set(t, 0);
    }
    return [...counts.entries()]
      .map(([tag, count]) => ({ tag, count, hidden: hiddenTagSet.has(tag) }))
      .sort(
        (a, b) =>
          Number(b.hidden) - Number(a.hidden) ||
          b.count - a.count ||
          a.tag.localeCompare(b.tag)
      );
  }, [photos, hiddenTags, hiddenTagSet]);

  const hiddenCount = useMemo(
    () => photos.filter((p) => Boolean(p.hidden) || p.tags.some((t) => hiddenTagSet.has(t))).length,
    [photos, hiddenTagSet]
  );

  // Manage list filtering
  const filteredManagePhotos = useMemo(() => {
    const q = manageQuery.trim().toLowerCase();
    return photos.filter((p) => {
      const isR2 = p.sourcePath.startsWith('r2/') || p.assets.thumb.startsWith('/r2/') || /^https?:\/\//.test(p.assets.thumb);
      const isEffectivelyHidden = Boolean(p.hidden) || p.tags.some((t) => hiddenTagSet.has(t));
      if (manageSource === 'r2' && !isR2) return false;
      if (manageSource === 'static' && isR2) return false;
      if (manageVisibility === 'visible' && isEffectivelyHidden) return false;
      if (manageVisibility === 'hidden' && !isEffectivelyHidden) return false;
      if (q) {
        const hay = [p.title, p.caption, p.location, p.series, p.exif.camera, ...p.tags]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [photos, manageQuery, manageSource, manageVisibility, hiddenTagSet]);

  const openEditPhoto = (photo: PhotoItem) => {
    setEditing({
      id: photo.id,
      title: photo.title,
      caption: photo.caption || '',
      location: photo.location || '',
      series: photo.series || '',
      tagsText: photo.tags.join(', '),
      featured: Boolean(photo.featured),
      hidden: Boolean(photo.hidden),
      dateTaken: photo.dateTaken,
    });
  };

  const handleToggleHidden = async (photo: PhotoItem) => {
    if (togglingHiddenId === photo.id) return;
    const nextHidden = !photo.hidden;
    setTogglingHiddenId(photo.id);
    try {
      const res = await fetch(`/api/admin/photos/${encodeURIComponent(photo.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hidden: nextHidden }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setSession((prev) => ({ ...prev, authenticated: false }));
        return;
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '操作失败');
      }
      await onSyncRemote();
      showToast('ok', nextHidden ? `已隐藏「${photo.title}」` : `已取消隐藏「${photo.title}」`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '操作失败');
    } finally {
      setTogglingHiddenId(null);
    }
  };

  const handleToggleTagHidden = async (tag: string, nextHidden: boolean): Promise<boolean> => {
    const cleanTag = tag.replace(/^#+/, '').trim();
    if (!cleanTag || togglingTag === cleanTag) return false;
    setTogglingTag(cleanTag);
    try {
      const res = await fetch('/api/admin/tags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag: cleanTag, hidden: nextHidden }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setSession((prev) => ({ ...prev, authenticated: false }));
        return false;
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '操作失败');
      }
      await onSyncRemote();
      const matchedCount = photos.filter((p) => p.tags.includes(cleanTag)).length;
      showToast(
        'ok',
        nextHidden
          ? matchedCount > 0
            ? `已隐藏标签 #${cleanTag}（${matchedCount} 张照片）`
            : `已隐藏标签 #${cleanTag}（后续含此标签的照片将自动隐藏）`
          : `已取消隐藏标签 #${cleanTag}`
      );
      return true;
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '操作失败');
      return false;
    } finally {
      setTogglingTag(null);
    }
  };

  const handleAddHiddenTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTag = newHiddenTag.replace(/^#+/, '').trim();
    if (!cleanTag) return;
    if (hiddenTagSet.has(cleanTag)) {
      setNewHiddenTag('');
      showToast('ok', `标签 #${cleanTag} 已处于隐藏状态`);
      return;
    }
    const ok = await handleToggleTagHidden(cleanTag, true);
    if (ok) setNewHiddenTag('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || savingEdit) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/photos/${encodeURIComponent(editing.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editing.title.trim(),
          caption: editing.caption.trim(),
          location: editing.location.trim(),
          series: editing.series.trim(),
          tags: parseTags(editing.tagsText),
          featured: editing.featured,
          hidden: editing.hidden,
          dateTaken: editing.dateTaken.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setSession((prev) => ({ ...prev, authenticated: false }));
        return;
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '保存失败');
      }
      await onSyncRemote();
      setEditing(null);
      showToast('ok', '照片信息已更新并实时生效');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '保存失败');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePhoto = async (photo: PhotoItem) => {
    const isR2 = photo.sourcePath.startsWith('r2/') || photo.assets.thumb.startsWith('/r2/');
    const confirmed = window.confirm(
      isR2
        ? `确定要删除「${photo.title}」吗？\n这将同时永久删除 R2 中对应的 WebP 文件。`
        : `确定要从线上画廊隐藏「${photo.title}」吗？`
    );
    if (!confirmed) return;

    setDeletingId(photo.id);
    try {
      const res = await fetch(`/api/admin/photos/${encodeURIComponent(photo.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setSession((prev) => ({ ...prev, authenticated: false }));
        return;
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '删除失败');
      }
      if (editing?.id === photo.id) setEditing(null);
      await onSyncRemote();
      showToast('ok', isR2 ? '已从 R2 永久删除' : '已从线上画廊移除');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeletingId(null);
    }
  };

  // Loading state
  if (session.loading) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center"
        style={{ backgroundColor: 'var(--bg)', color: 'var(--fg)' }}
      >
        <div className="flex items-center gap-2.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="font-mono-tech tracking-widest uppercase">VERIFYING SESSION…</span>
        </div>
      </div>
    );
  }

  // Password Gate
  if (!session.authenticated) {
    return (
      <div
        className="animate-lightbox-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-5"
        style={{ backgroundColor: 'var(--bg)', color: 'var(--fg)' }}
        role="dialog"
        aria-modal="true"
        aria-label="后台登录"
      >
        <div
          className="relative w-full max-w-md border p-7 sm:p-10"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--frame-shadow-hover)',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="返回画廊"
            className="absolute top-5 right-5 flex h-8 w-8 items-center justify-center rounded-full border transition-opacity hover:opacity-70 cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
          </button>

          <div className="space-y-6">
            <header className="space-y-2">
              <div
                className="font-mono-tech inline-flex items-center gap-1.5 text-[10px] tracking-[0.22em] uppercase"
                style={{ color: 'var(--accent)' }}
              >
                <Lock className="h-3 w-3" />
                <span>DARKROOM ADMIN · R2 STORAGE</span>
              </div>
              <h2 className="font-serif-editorial text-3xl font-medium tracking-[0.06em]">
                {siteConfig.brand} 影像后台
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                输入管理员密码以直接上传照片至 Cloudflare R2（原图仅在本地浏览器提取 EXIF 与压图，不上传不保存）。
              </p>
            </header>

            {session.apiUnavailable ? (
              <div
                className="space-y-2 rounded-sm border p-4 text-xs leading-relaxed"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--fg-secondary)',
                }}
              >
                <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--accent)' }}>
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>未检测到 Cloudflare Pages Functions 接口</span>
                </div>
                <p>
                  纯 <code className="font-mono-tech">npm run dev</code> 仅运行前端静态服务。如需在本地调试 R2 后台，请运行{' '}
                  <code className="font-mono-tech">npm run cf:dev</code>，或部署到 Cloudflare Pages 后访问{' '}
                  <code className="font-mono-tech">/admin</code>。
                </p>
              </div>
            ) : !session.configured ? (
              <div
                className="space-y-2 rounded-sm border p-4 text-xs leading-relaxed"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--fg-secondary)',
                }}
              >
                <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--accent)' }}>
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>尚未配置后台密码 (ADMIN_PASSWORD)</span>
                </div>
                <p>
                  请在 Cloudflare Pages 项目设置 → <strong>Variables and Secrets</strong> 添加{' '}
                  <code className="font-mono-tech">ADMIN_PASSWORD</code>，并在{' '}
                  <strong>Bindings</strong> 中绑定 R2 存储桶 <code className="font-mono-tech">PHOTO_BUCKET</code> 后重新部署。
                </p>
              </div>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-password"
                    className="font-mono-tech block text-[10px] tracking-[0.18em] uppercase"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    ADMIN PASSWORD
                  </label>
                  <div
                    className="flex items-center rounded-sm border px-3"
                    style={{
                      borderColor: loginError ? '#dc2626' : 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                    }}
                  >
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoFocus
                      autoComplete="current-password"
                      placeholder="请输入后台管理密码"
                      className="h-11 w-full bg-transparent text-sm focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {loginError && (
                  <p className="text-xs" style={{ color: '#dc2626' }}>
                    {loginError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loginBusy || !password.trim()}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-sm text-xs font-medium tracking-[0.16em] uppercase transition-opacity hover:opacity-90 disabled:opacity-45 cursor-pointer"
                  style={{ backgroundColor: 'var(--fg)', color: 'var(--bg)' }}
                >
                  {loginBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>进入管理后台</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Admin Studio
  return (
    <div
      className="fixed inset-0 z-50 flex h-dvh flex-col"
      style={{ backgroundColor: 'var(--bg)', color: 'var(--fg)' }}
      role="dialog"
      aria-modal="true"
      aria-label="影像管理后台"
    >
      {/* Top Bar */}
      <header
        className="shrink-0 border-b"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border)',
        }}
      >
        {/* Row 1: Brand + (Desktop Tabs) + Actions */}
        <div className="flex h-14 items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="font-serif-editorial shrink-0 whitespace-nowrap text-lg font-medium tracking-[0.12em] sm:text-xl">
              {siteConfig.brand}
            </span>
            <span
              className="font-mono-tech shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] tracking-[0.12em] uppercase"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              R2 ADMIN
            </span>

            {/* Desktop Inline Tabs */}
            <div
              className="ml-2 hidden shrink-0 items-center rounded-full border p-0.5 md:flex"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
            >
              <button
                type="button"
                onClick={() => setTab('upload')}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs transition-colors cursor-pointer"
                style={{
                  backgroundColor: tab === 'upload' ? 'var(--fg)' : 'transparent',
                  color: tab === 'upload' ? 'var(--bg)' : 'var(--fg-secondary)',
                }}
              >
                <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                <span>上传照片</span>
                {queue.length > 0 && (
                  <span className="font-mono-tech text-[10px] opacity-80">({queue.length})</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab('manage')}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs transition-colors cursor-pointer"
                style={{
                  backgroundColor: tab === 'manage' ? 'var(--fg)' : 'transparent',
                  color: tab === 'manage' ? 'var(--bg)' : 'var(--fg-secondary)',
                }}
              >
                <Cloud className="h-3.5 w-3.5 shrink-0" />
                <span>管理图库</span>
                <span className="font-mono-tech text-[10px] opacity-80">({photos.length})</span>
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {toast && (
              <span
                className="font-mono-tech hidden items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] lg:inline-flex"
                style={{
                  backgroundColor:
                    toast.type === 'ok' ? 'var(--accent-soft)' : 'rgba(220,38,38,0.14)',
                  color: toast.type === 'ok' ? 'var(--accent)' : '#dc2626',
                }}
              >
                {toast.type === 'ok' && <Check className="h-3 w-3 shrink-0" />}
                <span>{toast.text}</span>
              </span>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs transition-opacity hover:opacity-75 sm:px-3 cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
              title="退出管理员登录"
              aria-label="退出管理员登录"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">退出</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-xs transition-opacity hover:opacity-75 sm:gap-1.5 sm:px-3 cursor-pointer"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--fg)' }}
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">返回</span>
              <span className="hidden sm:inline">返回画廊</span>
            </button>
          </div>
        </div>

        {/* Row 2: Mobile / Tablet Full-Width Tab Switcher */}
        <div className="px-4 pb-2.5 md:hidden">
          <div
            className="grid grid-cols-2 rounded-full border p-0.5"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
          >
            <button
              type="button"
              onClick={() => setTab('upload')}
              className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full py-1.5 text-xs transition-colors cursor-pointer"
              style={{
                backgroundColor: tab === 'upload' ? 'var(--fg)' : 'transparent',
                color: tab === 'upload' ? 'var(--bg)' : 'var(--fg-secondary)',
              }}
            >
              <CloudUpload className="h-3.5 w-3.5 shrink-0" />
              <span>上传照片</span>
              {queue.length > 0 && (
                <span className="font-mono-tech text-[10px] opacity-80">({queue.length})</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('manage')}
              className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full py-1.5 text-xs transition-colors cursor-pointer"
              style={{
                backgroundColor: tab === 'manage' ? 'var(--fg)' : 'transparent',
                color: tab === 'manage' ? 'var(--bg)' : 'var(--fg-secondary)',
              }}
            >
              <Cloud className="h-3.5 w-3.5 shrink-0" />
              <span>管理图库</span>
              <span className="font-mono-tech text-[10px] opacity-80">({photos.length})</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile / Tablet Floating Toast */}
      {toast && (
        <div className="pointer-events-none fixed right-4 bottom-5 left-4 z-60 flex justify-center lg:hidden">
          <span
            className="font-mono-tech inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs shadow-lg backdrop-blur-md"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: toast.type === 'ok' ? 'var(--accent)' : '#dc2626',
              color: toast.type === 'ok' ? 'var(--accent)' : '#dc2626',
            }}
          >
            {toast.type === 'ok' && <Check className="h-3.5 w-3.5 shrink-0" />}
            <span>{toast.text}</span>
          </span>
        </div>
      )}

      {/* R2 Binding Warning */}
      {!session.hasBucket && (
        <div
          className="border-b px-6 py-2.5 text-xs"
          style={{
            backgroundColor: 'rgba(220, 38, 38, 0.08)',
            borderColor: 'rgba(220, 38, 38, 0.2)',
            color: '#dc2626',
          }}
        >
          提示：当前未检测到 R2 绑定 <code className="font-mono-tech">PHOTO_BUCKET</code>，请在 Cloudflare Pages 设置中绑定 R2 存储桶后再上传。
        </div>
      )}

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'upload' ? (
          <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:space-y-6 sm:px-8 sm:py-8">
            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files?.length) {
                  void handleFilesSelected(e.dataTransfer.files);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-3 rounded-sm border border-dashed px-6 py-10 text-center transition-colors cursor-pointer"
              style={{
                borderColor: dragOver ? 'var(--accent)' : 'var(--border-strong)',
                backgroundColor: dragOver ? 'var(--accent-soft)' : 'var(--bg-elevated)',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.heic,.heif"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <div
                className="flex h-12 w-12 items-center justify-center rounded-full border"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
              >
                <ImagePlus className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              </div>
              <div className="space-y-1">
                <p className="font-serif-editorial text-xl tracking-wide">
                  拖拽照片到这里，或点击批量选择
                </p>
                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                  在浏览器本地提取完整 EXIF / GPS / 直方图并压缩为 3 档 WebP（800 / 1600 / 2600px），
                  <strong style={{ color: 'var(--fg-secondary)' }}>原图不上传、不保存在 R2</strong>
                </p>
              </div>
            </div>

            {/* Batch Presets Bar */}
            <div
              className="flex flex-col gap-3 rounded-sm border p-4 sm:flex-row sm:items-end"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            >
              <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
                <MiniInput
                  label="本批默认系列 (SERIES)"
                  value={batchSeries}
                  onChange={setBatchSeries}
                  placeholder="例如：西北行 / Street"
                />
                <MiniInput
                  label="本批默认地点 (LOCATION)"
                  value={batchLocation}
                  onChange={setBatchLocation}
                  placeholder="例如：京都 · 东山"
                />
                <MiniInput
                  label="本批默认标签 (TAGS)"
                  value={batchTags}
                  onChange={setBatchTags}
                  placeholder="逗号分隔，如：胶片, 日落"
                />
              </div>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={applyBatchMetaToReady}
                  className="h-9 shrink-0 rounded-sm border px-3.5 text-xs transition-opacity hover:opacity-80 cursor-pointer"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--fg)' }}
                >
                  应用到待传队列
                </button>
              )}
            </div>

            {/* Upload Queue Header */}
            {queue.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="font-mono-tech text-xs" style={{ color: 'var(--fg-muted)' }}>
                  队列共 {queue.length} 张 · 待上传 {readyCount} 张
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      for (const i of queue) {
                        if (i.processed?.previewUrl) URL.revokeObjectURL(i.processed.previewUrl);
                      }
                      setQueue([]);
                    }}
                    disabled={uploadingAll}
                    className="rounded-full border px-3 py-1.5 text-xs disabled:opacity-40 cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                  >
                    清空队列
                  </button>
                  <button
                    type="button"
                    onClick={handleUploadAll}
                    disabled={uploadingAll || readyCount === 0 || !session.hasBucket}
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: 'var(--fg)', color: 'var(--bg)' }}
                  >
                    {uploadingAll ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>正在上传至 R2…</span>
                      </>
                    ) : (
                      <>
                        <CloudUpload className="h-3.5 w-3.5" />
                        <span>上传全部至 R2 ({readyCount})</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Queue Items */}
            <div className="space-y-4">
              {queue.map((item) => {
                const p = item.processed;
                const savedRatio =
                  p && p.originalBytes > 0
                    ? Math.max(0, Math.round((1 - p.totalCompressedBytes / p.originalBytes) * 100))
                    : 0;

                return (
                  <div
                    key={item.localId}
                    className="grid grid-cols-1 gap-5 rounded-sm border p-4 md:grid-cols-[200px_1fr]"
                    style={{
                      borderColor:
                        item.status === 'done'
                          ? 'var(--accent)'
                          : item.status === 'error'
                            ? '#dc2626'
                            : 'var(--border)',
                      backgroundColor: 'var(--bg-elevated)',
                    }}
                  >
                    {/* Preview Column */}
                    <div className="space-y-2">
                      <div
                        className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-sm"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        {p ? (
                          <img
                            src={p.previewUrl}
                            alt={item.title || item.fileName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--fg-muted)' }} />
                        )}

                        {item.status === 'done' && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-white"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              <Check className="h-3.5 w-3.5" />
                              已存入 R2
                            </span>
                          </div>
                        )}
                      </div>

                      {p && (
                        <div className="font-mono-tech space-y-0.5 text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                          <div>
                            {p.width}×{p.height} · {formatShortDate({ year: Number(p.dateTaken.slice(0, 4)), month: Number(p.dateTaken.slice(5, 7)), day: Number(p.dateTaken.slice(8, 10)) } as PhotoItem)}
                          </div>
                          <div>
                            原图 {formatFileSize(p.originalBytes)} → R2 {formatFileSize(p.totalCompressedBytes)}
                            {savedRatio > 0 ? ` (-${savedRatio}%)` : ''}
                          </div>
                          {p.exif.camera && <div className="truncate">{p.exif.camera}</div>}
                          {formatExifInline(p.exif) && <div className="truncate">{formatExifInline(p.exif)}</div>}
                          {p.exif.gps && (
                            <a
                              href={`https://www.google.com/maps?q=${p.exif.gps.latitude},${p.exif.gps.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 hover:underline"
                              style={{ color: 'var(--accent)' }}
                            >
                              <MapPin className="h-2.5 w-2.5" />
                              <span>{formatGpsCoords(p.exif.gps.latitude, p.exif.gps.longitude)}</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Metadata Form Column */}
                    <div className="flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-mono-tech truncate text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                          {item.fileName}
                          {item.status === 'processing' && ' · 正在浏览器本地提取 EXIF 与压图…'}
                          {item.status === 'uploading' && ' · 正在上传 3 档 WebP 到 R2…'}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeQueueItem(item.localId)}
                          disabled={item.status === 'uploading'}
                          className="p-1 opacity-60 hover:opacity-100 disabled:opacity-30 cursor-pointer"
                          title="从队列移除"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      {item.error && (
                        <div className="text-xs" style={{ color: '#dc2626' }}>
                          {item.error}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <MiniInput
                          label="标题 (TITLE)"
                          value={item.title}
                          onChange={(v) => updateQueueItem(item.localId, { title: v })}
                          placeholder="照片标题"
                          disabled={item.status === 'uploading' || item.status === 'done'}
                        />
                        <MiniInput
                          label="拍摄地点 (LOCATION)"
                          value={item.location}
                          onChange={(v) => updateQueueItem(item.localId, { location: v })}
                          placeholder="例如：青海 · 茶卡"
                          disabled={item.status === 'uploading' || item.status === 'done'}
                        />
                        <MiniInput
                          label="系列 (SERIES)"
                          value={item.series}
                          onChange={(v) => updateQueueItem(item.localId, { series: v })}
                          placeholder="例如：西北行"
                          disabled={item.status === 'uploading' || item.status === 'done'}
                        />
                        <MiniInput
                          label="标签 (TAGS，逗号分隔)"
                          value={item.tagsText}
                          onChange={(v) => updateQueueItem(item.localId, { tagsText: v })}
                          placeholder="风光, 日落"
                          disabled={item.status === 'uploading' || item.status === 'done'}
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          className="font-mono-tech block text-[10px] tracking-[0.14em] uppercase"
                          style={{ color: 'var(--fg-muted)' }}
                        >
                          描述 / 故事 (CAPTION)
                        </label>
                        <textarea
                          rows={2}
                          value={item.caption}
                          disabled={item.status === 'uploading' || item.status === 'done'}
                          onChange={(e) => updateQueueItem(item.localId, { caption: e.target.value })}
                          placeholder="记录光线与拍摄故事（可选）…"
                          className="w-full resize-none rounded-sm border px-2.5 py-1.5 text-xs leading-relaxed focus:outline-none disabled:opacity-60"
                          style={{
                            borderColor: 'var(--border-strong)',
                            backgroundColor: 'var(--bg)',
                            color: 'var(--fg)',
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={item.featured}
                            disabled={item.status === 'uploading' || item.status === 'done'}
                            onChange={(e) =>
                              updateQueueItem(item.localId, { featured: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#8b5e3c]"
                          />
                          <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                          <span style={{ color: 'var(--fg-secondary)' }}>精选大图展示</span>
                        </label>

                        {item.status !== 'done' && p && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await uploadSingleItem(item);
                              if (ok) {
                                await onSyncRemote();
                                showToast('ok', `「${item.title || item.fileName}」已上传至 R2`);
                              }
                            }}
                            disabled={item.status === 'uploading' || uploadingAll || !session.hasBucket}
                            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-opacity hover:opacity-80 disabled:opacity-40 cursor-pointer"
                            style={{ borderColor: 'var(--border-strong)', color: 'var(--fg)' }}
                          >
                            {item.status === 'uploading' ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <CloudUpload className="h-3 w-3" />
                            )}
                            <span>{item.status === 'error' ? '重试上传' : '单独上传'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Manage Existing Photos Tab */
          <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-8 sm:py-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="flex w-full max-w-xs items-center gap-2 rounded-full border px-3.5 py-1.5"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
              >
                <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--fg-muted)' }} />
                <input
                  type="text"
                  value={manageQuery}
                  onChange={(e) => setManageQuery(e.target.value)}
                  placeholder="搜索标题、地点、相机、系列…"
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['all', '全部状态'],
                      ['visible', '公开'],
                      ['hidden', `已隐藏${hiddenCount > 0 ? ` (${hiddenCount})` : ''}`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setManageVisibility(key)}
                      className="whitespace-nowrap rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer"
                      style={{
                        borderColor: manageVisibility === key ? 'var(--accent)' : 'var(--border)',
                        backgroundColor:
                          manageVisibility === key ? 'var(--accent-soft)' : 'transparent',
                        color: manageVisibility === key ? 'var(--accent)' : 'var(--fg-secondary)',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['all', '全部来源'],
                      ['r2', 'R2 云端'],
                      ['static', '静态内置'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setManageSource(key)}
                      className="whitespace-nowrap rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer"
                      style={{
                        borderColor: manageSource === key ? 'var(--fg)' : 'var(--border)',
                        backgroundColor: manageSource === key ? 'var(--fg)' : 'transparent',
                        color: manageSource === key ? 'var(--bg)' : 'var(--fg-secondary)',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Tag Visibility Management Bar */}
            <div
              className="flex flex-col gap-3 rounded-sm border p-3.5 sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span
                  className="font-mono-tech inline-flex shrink-0 items-center gap-1.5 text-[10px] tracking-[0.16em] uppercase"
                  style={{ color: 'var(--fg-muted)' }}
                >
                  <Tag className="h-3 w-3" />
                  <span>标签隐藏</span>
                </span>

                {tagEntries.length === 0 ? (
                  <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                    暂无照片标签，可先预添加需要隐藏的标签
                  </span>
                ) : (
                  tagEntries.map(({ tag, count, hidden }) => {
                    const busy = togglingTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => void handleToggleTagHidden(tag, !hidden)}
                        disabled={busy}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] transition-colors hover:opacity-80 disabled:opacity-45 cursor-pointer"
                        style={{
                          borderColor: hidden ? 'var(--accent)' : 'var(--border-strong)',
                          borderStyle: hidden ? 'dashed' : 'solid',
                          backgroundColor: hidden ? 'var(--accent-soft)' : 'transparent',
                          color: hidden ? 'var(--accent)' : 'var(--fg-secondary)',
                        }}
                        title={
                          hidden
                            ? `点击取消隐藏 #${tag}（恢复 ${count} 张照片在公开画廊展示）`
                            : `点击隐藏 #${tag}（将在公开画廊隐藏包含该标签的 ${count} 张照片）`
                        }
                      >
                        {busy ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        ) : hidden ? (
                          <EyeOff className="h-2.5 w-2.5" />
                        ) : (
                          <Eye className="h-2.5 w-2.5 opacity-60" />
                        )}
                        <span className={hidden ? 'line-through' : ''}>#{tag}</span>
                        <span className="font-mono-tech text-[10px] opacity-65">{count}</span>
                      </button>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleAddHiddenTag} className="flex shrink-0 items-center gap-1.5">
                <input
                  type="text"
                  value={newHiddenTag}
                  onChange={(e) => setNewHiddenTag(e.target.value)}
                  placeholder="输入要隐藏的标签"
                  className="h-7 w-36 rounded-full border px-3 text-xs focus:outline-none sm:w-40"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg)',
                    color: 'var(--fg)',
                  }}
                />
                <button
                  type="submit"
                  disabled={!newHiddenTag.trim() || togglingTag !== null}
                  className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-[11px] transition-opacity hover:opacity-80 disabled:opacity-40 cursor-pointer"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--fg)',
                    color: 'var(--bg)',
                  }}
                >
                  <EyeOff className="h-3 w-3" />
                  <span>隐藏</span>
                </button>
              </form>
            </div>

            {filteredManagePhotos.length === 0 ? (
              <div
                className="rounded-sm border py-16 text-center text-xs"
                style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
              >
                当前筛选条件下没有照片
              </div>
            ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredManagePhotos.map((photo) => {
                const isR2 =
                  photo.sourcePath.startsWith('r2/') ||
                  photo.assets.thumb.startsWith('/r2/') ||
                  /^https?:\/\//.test(photo.assets.thumb);
                const isHiddenByPhoto = Boolean(photo.hidden);
                const photoHiddenTags = photo.tags.filter((t) => hiddenTagSet.has(t));
                const isHiddenByTag = photoHiddenTags.length > 0;
                const isHidden = isHiddenByPhoto || isHiddenByTag;

                return (
                  <div
                    key={photo.id}
                    className="flex gap-3 rounded-sm border p-3 transition-opacity"
                    style={{
                      borderColor: isHidden ? 'var(--border-strong)' : 'var(--border)',
                      borderStyle: isHidden ? 'dashed' : 'solid',
                      backgroundColor: 'var(--bg-elevated)',
                    }}
                  >
                    <div
                      className="relative h-20 w-20 shrink-0 overflow-hidden rounded-sm"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <img
                        src={photo.assets.thumb}
                        alt={photo.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-opacity"
                        style={{ opacity: isHidden ? 0.45 : 1 }}
                      />
                      {isHidden && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                          <span className="inline-flex items-center gap-0.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-white">
                            <EyeOff className="h-2.5 w-2.5" />
                            <span>{isHiddenByPhoto ? '已隐藏' : '标签隐藏'}</span>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3
                            className="truncate text-sm font-medium"
                            style={{ opacity: isHidden ? 0.65 : 1 }}
                          >
                            {photo.title}
                          </h3>
                          <span
                            className="font-mono-tech shrink-0 rounded px-1.5 py-0.5 text-[9px] uppercase"
                            style={{
                              backgroundColor: isR2 ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                              color: isR2 ? 'var(--accent)' : 'var(--fg-muted)',
                            }}
                          >
                            {isR2 ? 'R2' : 'STATIC'}
                          </span>
                        </div>
                        <div className="font-mono-tech truncate text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                          {formatFullTimestamp(photo.dateTaken)}
                        </div>
                        <div className="truncate text-[11px]" style={{ color: 'var(--fg-secondary)' }}>
                          {[photo.series, photo.location, photo.exif.camera]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                        {photo.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {photo.tags.map((tag) => {
                              const tagHidden = hiddenTagSet.has(tag);
                              return (
                                <span
                                  key={tag}
                                  className="inline-flex items-center gap-0.5 rounded px-1.5 py-0 text-[10px]"
                                  style={{
                                    backgroundColor: tagHidden
                                      ? 'var(--accent-soft)'
                                      : 'var(--bg-subtle)',
                                    color: tagHidden ? 'var(--accent)' : 'var(--fg-muted)',
                                  }}
                                >
                                  {tagHidden && <EyeOff className="h-2.5 w-2.5" />}
                                  <span>#{tag}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditPhoto(photo)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] hover:opacity-75 cursor-pointer"
                          style={{ borderColor: 'var(--border-strong)', color: 'var(--fg)' }}
                        >
                          <PenLine className="h-3 w-3" />
                          <span>编辑</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleHidden(photo)}
                          disabled={togglingHiddenId === photo.id}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] hover:opacity-75 disabled:opacity-40 cursor-pointer"
                          style={{
                            borderColor: isHiddenByPhoto ? 'var(--accent)' : 'var(--border-strong)',
                            backgroundColor: isHiddenByPhoto ? 'var(--accent-soft)' : 'transparent',
                            color: isHiddenByPhoto ? 'var(--accent)' : 'var(--fg-secondary)',
                          }}
                          title={
                            isHiddenByPhoto
                              ? '取消单独隐藏（若仍含隐藏标签则仍不公开显示）'
                              : '仅在前台隐藏，不删除 R2 文件'
                          }
                        >
                          {togglingHiddenId === photo.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : isHiddenByPhoto ? (
                            <Eye className="h-3 w-3" />
                          ) : (
                            <EyeOff className="h-3 w-3" />
                          )}
                          <span>{isHiddenByPhoto ? '取消隐藏' : '隐藏'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePhoto(photo)}
                          disabled={deletingId === photo.id}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] hover:opacity-75 disabled:opacity-40 cursor-pointer"
                          style={{ borderColor: 'rgba(220,38,38,0.3)', color: '#dc2626' }}
                        >
                          {deletingId === photo.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          <span>删除</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        )}
      </div>

      {/* Edit Existing Photo Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 backdrop-blur-sm sm:p-5"
          style={{ backgroundColor: 'rgba(12,12,13,0.58)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditing(null);
          }}
        >
          <form
            onSubmit={handleSaveEdit}
            className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto border p-5 sm:p-7"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--frame-shadow-hover)',
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-editorial text-2xl font-medium">编辑照片信息</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <MiniInput
              label="标题 (TITLE)"
              value={editing.title}
              onChange={(v) => setEditing({ ...editing, title: v })}
            />
            <div className="space-y-1">
              <label
                className="font-mono-tech block text-[10px] tracking-[0.14em] uppercase"
                style={{ color: 'var(--fg-muted)' }}
              >
                描述 (CAPTION)
              </label>
              <textarea
                rows={3}
                value={editing.caption}
                onChange={(e) => setEditing({ ...editing, caption: e.target.value })}
                className="w-full resize-y rounded-sm border px-2.5 py-2 text-xs leading-relaxed focus:outline-none"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--fg)',
                }}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <MiniInput
                label="拍摄地点 (LOCATION)"
                value={editing.location}
                onChange={(v) => setEditing({ ...editing, location: v })}
              />
              <MiniInput
                label="系列 (SERIES)"
                value={editing.series}
                onChange={(v) => setEditing({ ...editing, series: v })}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <MiniInput
                label="标签 (TAGS，逗号分隔)"
                value={editing.tagsText}
                onChange={(v) => setEditing({ ...editing, tagsText: v })}
              />
              <MiniInput
                label="拍摄时间 (DATE TAKEN)"
                value={editing.dateTaken}
                onChange={(v) => setEditing({ ...editing, dateTaken: v })}
              />
            </div>

            {(() => {
              const matchedHidden = parseTags(editing.tagsText).filter((t) => hiddenTagSet.has(t));
              if (matchedHidden.length === 0) return null;
              return (
                <p
                  className="flex items-center gap-1.5 text-[11px]"
                  style={{ color: 'var(--accent)' }}
                >
                  <EyeOff className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    含隐藏标签 {matchedHidden.map((t) => `#${t}`).join('、')}，保存后将在公开画廊隐藏
                  </span>
                </p>
              );
            })()}

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.featured}
                  onChange={(e) => setEditing({ ...editing, featured: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#8b5e3c]"
                />
                <span>精选大图展示 (featured)</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.hidden}
                  onChange={(e) => setEditing({ ...editing, hidden: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#8b5e3c]"
                />
                <span>隐藏照片（不在公开画廊展示）</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-full border px-4 py-1.5 text-xs cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-full px-5 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
                style={{ backgroundColor: 'var(--fg)', color: 'var(--bg)' }}
              >
                {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>保存更改</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function MiniInput({
  label,
  value,
  onChange,
  placeholder,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1">
      <label
        className="font-mono-tech block text-[10px] tracking-[0.14em] uppercase"
        style={{ color: 'var(--fg-muted)' }}
      >
        {label}
      </label>
      <input
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-sm border px-2.5 text-xs focus:outline-none disabled:opacity-60"
        style={{
          borderColor: 'var(--border-strong)',
          backgroundColor: 'var(--bg)',
          color: 'var(--fg)',
        }}
      />
    </div>
  );
}
