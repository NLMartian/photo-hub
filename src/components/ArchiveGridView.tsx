import type { PhotoItem } from '../types/photo';
import { formatShortDate } from '../utils/format';
import { PhotoFrame } from './PhotoFrame';

interface ArchiveGridViewProps {
  photos: PhotoItem[];
  onSelectPhoto: (photo: PhotoItem) => void;
}

export function ArchiveGridView({ photos, onSelectPhoto }: ArchiveGridViewProps) {
  return (
    <div className="columns-1 gap-6 sm:columns-2 lg:columns-3 xl:gap-8">
      {photos.map((photo, idx) => (
        <div key={photo.id} className="mb-6 break-inside-avoid xl:mb-8">
          <PhotoFrame
            photo={photo}
            plateNumber={idx + 1}
            variant="compact"
            onSelect={onSelectPhoto}
          />
          <div className="mt-2 flex items-center justify-between px-0.5 text-[11px]">
            <span
              className="font-mono-tech tracking-wider"
              style={{ color: 'var(--fg-muted)' }}
            >
              {String(idx + 1).padStart(2, '0')} · {formatShortDate(photo)}
            </span>
            <span
              className="truncate pl-3 text-xs"
              style={{ color: 'var(--fg-secondary)' }}
            >
              {photo.title}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
