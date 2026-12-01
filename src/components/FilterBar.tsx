import { RotateCcw, Search } from 'lucide-react';

export interface FilterState {
  year: number | null;
  camera: string | null;
  series: string | null;
  query: string;
}

interface FilterBarProps {
  open: boolean;
  filters: FilterState;
  years: number[];
  cameras: string[];
  seriesList: string[];
  totalCount: number;
  filteredCount: number;
  onChange: (next: FilterState) => void;
  onReset: () => void;
}

export function FilterBar({
  open,
  filters,
  years,
  cameras,
  seriesList,
  totalCount,
  filteredCount,
  onChange,
  onReset,
}: FilterBarProps) {
  if (!open) return null;

  const hasActive =
    filters.year !== null ||
    filters.camera !== null ||
    filters.series !== null ||
    filters.query.trim().length > 0;

  return (
    <section
      className="border-b transition-colors"
      style={{
        borderColor: 'var(--border)',
        backgroundColor: 'var(--bg-elevated)',
      }}
      aria-label="档案筛选"
    >
      <div className="mx-auto max-w-[1440px] space-y-4 px-5 py-5 sm:px-8 lg:px-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Input */}
          <div
            className="flex w-full max-w-xs items-center gap-2 rounded-full border px-3.5 py-1.5"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--bg)',
            }}
          >
            <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--fg-muted)' }} />
            <input
              type="text"
              value={filters.query}
              onChange={(e) => onChange({ ...filters, query: e.target.value })}
              placeholder="搜索标题、地点、镜头或标签…"
              className="w-full bg-transparent text-xs focus:outline-none"
              style={{ color: 'var(--fg)' }}
            />
          </div>

          <div className="flex items-center gap-4 text-xs" style={{ color: 'var(--fg-muted)' }}>
            <span className="font-mono-tech">
              {filteredCount} / {totalCount} FRAMES
            </span>
            {hasActive && (
              <button
                type="button"
                onClick={onReset}
                className="flex items-center gap-1 transition-colors hover:opacity-75 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <RotateCcw className="h-3 w-3" />
                <span>重置</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-x-8 md:gap-y-3">
          {/* Years */}
          {years.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="font-mono-tech mr-1.5 text-[10px] tracking-[0.18em] uppercase"
                style={{ color: 'var(--fg-muted)' }}
              >
                YEAR
              </span>
              <FilterPill
                active={filters.year === null}
                onClick={() => onChange({ ...filters, year: null })}
                label="全部"
              />
              {years.map((y) => (
                <FilterPill
                  key={y}
                  active={filters.year === y}
                  onClick={() => onChange({ ...filters, year: filters.year === y ? null : y })}
                  label={String(y)}
                  mono
                />
              ))}
            </div>
          )}

          {/* Cameras */}
          {cameras.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="font-mono-tech mr-1.5 text-[10px] tracking-[0.18em] uppercase"
                style={{ color: 'var(--fg-muted)' }}
              >
                CAMERA
              </span>
              <FilterPill
                active={filters.camera === null}
                onClick={() => onChange({ ...filters, camera: null })}
                label="全部"
              />
              {cameras.map((cam) => (
                <FilterPill
                  key={cam}
                  active={filters.camera === cam}
                  onClick={() =>
                    onChange({ ...filters, camera: filters.camera === cam ? null : cam })
                  }
                  label={cam}
                />
              ))}
            </div>
          )}

          {/* Series */}
          {seriesList.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="font-mono-tech mr-1.5 text-[10px] tracking-[0.18em] uppercase"
                style={{ color: 'var(--fg-muted)' }}
              >
                SERIES
              </span>
              <FilterPill
                active={filters.series === null}
                onClick={() => onChange({ ...filters, series: null })}
                label="全部"
              />
              {seriesList.map((s) => (
                <FilterPill
                  key={s}
                  active={filters.series === s}
                  onClick={() =>
                    onChange({ ...filters, series: filters.series === s ? null : s })
                  }
                  label={s}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function FilterPill({
  label,
  active,
  onClick,
  mono,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  mono?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 text-xs transition-all cursor-pointer ${
        mono ? 'font-mono-tech' : ''
      }`}
      style={{
        borderColor: active ? 'var(--fg)' : 'var(--border)',
        backgroundColor: active ? 'var(--fg)' : 'transparent',
        color: active ? 'var(--bg)' : 'var(--fg-secondary)',
      }}
    >
      {label}
    </button>
  );
}
