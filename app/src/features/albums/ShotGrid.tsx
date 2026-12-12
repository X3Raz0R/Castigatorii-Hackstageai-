import { memo, useMemo } from 'react';
import type { Shot } from '@shared/v2';
import { Play } from 'lucide-react';
import { haptic } from '@/ui';
import { clock, gridBlocks } from './layout';
import { MiniInset } from './InsetSquare';
import { ShotImage } from './ShotImage';
import './albums.css';

export interface ShotGridProps {
  shots: readonly Shot[];
  /** `index` is the position in `shots`. */
  onOpen(shot: Shot, index: number): void;
  /** Shifts the size rhythm, so stacked grids differ. */
  seed?: number;
}

/**
 * Tight grid of mixed sizes, edge to edge of its parent. Rows off screen skip
 * layout and paint (`content-visibility`), so hundreds of photos stay smooth.
 */
export const ShotGrid = memo(function ShotGrid({ shots, onOpen, seed = 0 }: ShotGridProps) {
  const blocks = useMemo(() => gridBlocks(shots.length, seed), [shots.length, seed]);
  return (
    <div className="al-grid">
      {blocks.map((b) => (
        <div key={b.from} className={`al-block al-block--${b.kind}`}>
          {shots.slice(b.from, b.from + b.count).map((shot, i) => (
            <button
              key={shot.id}
              type="button"
              className="al-cell"
              aria-label={`${shot.media === 'video' ? 'Video' : 'Poză'} de ${shot.authorName || 'un prieten'}, ${clock(shot.takenAt)}`}
              onClick={() => {
                haptic('light');
                onOpen(shot, b.from + i);
              }}
            >
              <ShotImage shot={shot} />
              {shot.double ? <MiniInset shot={shot} /> : null}
              {shot.media === 'video' ? <Play className="al-cell__play" size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
});
