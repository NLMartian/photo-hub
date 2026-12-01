import { Moon, SlidersHorizontal, Sun, Info, Rows3, LayoutGrid, PenLine } from 'lucide-react';
import { siteConfig } from '../config/site';

export type ViewMode = 'timeline' | 'archive';
export type ThemeMode = 'light' | 'dark';

interface HeaderProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  filterOpen: boolean;
  onToggleFilter: () => void;
  activeFilterCount: number;
  onOpenAbout: () => void;
  onOpenEditor?: () => void;
  onResetAll: () => void;
}

export function Header({
  viewMode,
  onViewModeChange,
  theme,
  onToggleTheme,
  filterOpen,
  onToggleFilter,
  activeFilterCount,
  onOpenAbout,
  onOpenEditor,
  onResetAll,
}: HeaderProps) {
  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md transition-colors duration-300"
      style={{
        backgroundColor: 'var(--backdrop)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
        {/* Brand Mark */}
        <button
          type="button"
          onClick={onResetAll}
          className="group flex items-baseline gap-2.5 text-left focus:outline-none cursor-pointer"
          aria-label="返回顶部并重置筛选"
        >
          <span className="font-serif-editorial text-2xl font-medium tracking-[0.14em] transition-opacity group-hover:opacity-75">
            {siteConfig.brand}
          </span>
          <span
            className="hidden h-3 w-px sm:inline-block"
            style={{ backgroundColor: 'var(--border-strong)' }}
          />
          <span
            className="font-serif-editorial hidden text-sm tracking-[0.22em] sm:inline-block"
            style={{ color: 'var(--fg-secondary)' }}
          >
            {siteConfig.brandSub}
          </span>
        </button>

        {/* Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* View Mode Switcher */}
          <div
            className="flex items-center rounded-full border p-0.5"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--bg-elevated)',
            }}
            role="tablist"
            aria-label="浏览视图切换"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'timeline'}
              onClick={() => onViewModeChange('timeline')}
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs tracking-wide transition-all cursor-pointer"
              style={{
                backgroundColor: viewMode === 'timeline' ? 'var(--fg)' : 'transparent',
                color: viewMode === 'timeline' ? 'var(--bg)' : 'var(--fg-secondary)',
              }}
            >
              <Rows3 className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>时间轴</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'archive'}
              onClick={() => onViewModeChange('archive')}
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs tracking-wide transition-all cursor-pointer"
              style={{
                backgroundColor: viewMode === 'archive' ? 'var(--fg)' : 'transparent',
                color: viewMode === 'archive' ? 'var(--bg)' : 'var(--fg-secondary)',
              }}
            >
              <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>索引</span>
            </button>
          </div>

          <div
            className="mx-1 hidden h-4 w-px sm:block"
            style={{ backgroundColor: 'var(--border)' }}
          />

          {/* Filter Trigger */}
          <button
            type="button"
            onClick={onToggleFilter}
            className="relative flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs tracking-wide transition-colors cursor-pointer"
            style={{
              borderColor:
                filterOpen || activeFilterCount > 0 ? 'var(--border-strong)' : 'var(--border)',
              backgroundColor:
                filterOpen || activeFilterCount > 0 ? 'var(--bg-subtle)' : 'transparent',
              color:
                filterOpen || activeFilterCount > 0 ? 'var(--fg)' : 'var(--fg-secondary)',
            }}
            aria-expanded={filterOpen}
            aria-label="筛选照片"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span className="hidden sm:inline">筛选</span>
            {activeFilterCount > 0 && (
              <span
                className="font-mono-tech flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px]"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: '#FDFCF9',
                }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Local Dev-Only Caption Editor Trigger */}
          {onOpenEditor && (
            <button
              type="button"
              onClick={onOpenEditor}
              className="flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs tracking-wide transition-colors hover:opacity-80 cursor-pointer"
              style={{
                borderColor: 'var(--accent)',
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
              title="本地可视化看图写文案（仅开发环境可见）"
            >
              <PenLine className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span className="hidden sm:inline">写文案</span>
            </button>
          )}

          {/* About Trigger */}
          <button
            type="button"
            onClick={onOpenAbout}
            className="flex h-9 w-9 items-center justify-center rounded-full border transition-colors hover:opacity-80 cursor-pointer"
            style={{
              borderColor: 'var(--border)',
              color: 'var(--fg-secondary)',
            }}
            aria-label="关于摄影集"
            title="关于"
          >
            <Info className="h-4 w-4" strokeWidth={1.5} />
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-full border transition-colors hover:opacity-80 cursor-pointer"
            style={{
              borderColor: 'var(--border)',
              color: 'var(--fg-secondary)',
            }}
            aria-label={theme === 'light' ? '切换至暗房模式' : '切换至宣纸白模式'}
            title={theme === 'light' ? '暗房深灰' : '宣纸白'}
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Sun className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
