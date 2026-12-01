interface HistogramProps {
  bins: number[];
  darkSurface?: boolean;
}

export function Histogram({ bins, darkSurface = true }: HistogramProps) {
  if (!bins || bins.length < 4) return null;

  const width = 280;
  const height = 64;
  const padY = 4;
  const usableHeight = height - padY * 2;
  const stepX = width / (bins.length - 1);

  const points = bins.map((v, i) => ({
    x: i * stepX,
    y: height - padY - (Math.max(0, Math.min(100, v)) / 100) * usableHeight,
  }));

  // Build smooth Catmull-Rom-like quadratic path
  let linePath = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    linePath += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  linePath += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;

  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  const strokeColor = darkSurface ? 'rgba(242, 239, 233, 0.72)' : 'rgba(23, 22, 20, 0.72)';
  const fillStart = darkSurface ? 'rgba(242, 239, 233, 0.24)' : 'rgba(23, 22, 20, 0.20)';
  const fillEnd = darkSurface ? 'rgba(242, 239, 233, 0.02)' : 'rgba(23, 22, 20, 0.02)';
  const gridColor = darkSurface ? 'rgba(242, 239, 233, 0.08)' : 'rgba(23, 22, 20, 0.08)';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span
          className="font-mono-tech text-[10px] tracking-[0.16em] uppercase"
          style={{ color: darkSurface ? 'rgba(242,239,233,0.45)' : 'var(--fg-muted)' }}
        >
          LUMINANCE HISTOGRAM
        </span>
        <span
          className="font-mono-tech text-[10px]"
          style={{ color: darkSurface ? 'rgba(242,239,233,0.35)' : 'var(--fg-muted)' }}
        >
          0 — 255
        </span>
      </div>
      <div
        className="overflow-hidden rounded-sm border px-2 pt-2 pb-1"
        style={{
          borderColor: darkSurface ? 'rgba(242,239,233,0.09)' : 'var(--border)',
          backgroundColor: darkSurface ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.015)',
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-14 w-full"
          preserveAspectRatio="none"
          aria-label="照片亮度直方图"
        >
          <defs>
            <linearGradient id="histGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={fillStart} />
              <stop offset="100%" stopColor={fillEnd} />
            </linearGradient>
          </defs>
          {/* Zone guide lines */}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <line
              key={ratio}
              x1={width * ratio}
              y1={0}
              x2={width * ratio}
              y2={height}
              stroke={gridColor}
              strokeWidth="1"
              strokeDasharray="2 3"
            />
          ))}
          <path d={areaPath} fill="url(#histGrad)" />
          <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="1.25" />
        </svg>
      </div>
    </div>
  );
}
