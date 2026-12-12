import type { CSSProperties } from 'react';
import type { Artist, Stage } from '@shared/contracts';
import { useStrings } from '@/lib/i18n';
import { useMap } from '@/state/map';
import { usePlayer } from '@/state/player';
import { cx } from '@/ui';
import { ArtistTile } from './ArtistTile';
import { EqBars } from './EqBars';
import { strings } from './strings';
import './stage.css';

export interface StageBubbleProps {
  stage: Stage;
  /** Who is on now; null shows the stage's initial instead. */
  artist: Artist | null;
  /** This stage's snippet is the one playing. */
  playing: boolean;
  /** The stage has a live point of view. */
  live: boolean;
  /** Defaults to "this stage is the map's selection". */
  selected?: boolean;
}

/** Diameter of the ring, for the map's marker offset (the ring's centre marks the stage). */
export const STAGE_BUBBLE_RING = 56;

const R = 26.5;
const CIRCUMFERENCE = 2 * Math.PI * R;

/**
 * Stage marker for the map: the current artist in a ring of the stage colour
 * with the stage name under it. Presentational — the map owns taps and long
 * presses; the pressed state comes from `:active`.
 */
export function StageBubble({ stage, artist, playing, live, selected }: StageBubbleProps) {
  const t = useStrings(strings);
  const selectedOnMap = useMap((s) => s.selected?.kind === 'stage' && s.selected.id === stage.id);
  // Subscribes to the 10 Hz progress only while this bubble is the one playing.
  const progress = usePlayer((s) => (playing && s.stageId === stage.id ? s.progress : 0));
  const isSelected = selected ?? selectedOnMap;

  return (
    <div
      className={cx('st-bubble', playing && 'is-playing', isSelected && 'is-selected')}
      style={{ '--st-color': stage.color } as CSSProperties}
      role="img"
      aria-label={t.bubbleAria(stage.name, artist?.name ?? null)}
    >
      <div className="st-bubble__ring">
        <svg className="st-bubble__arc" viewBox="0 0 56 56" aria-hidden="true">
          <circle className="is-track" cx="28" cy="28" r={R} />
          {playing ? (
            <circle
              className="is-progress"
              cx="28"
              cy="28"
              r={R}
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, progress)))}
            />
          ) : null}
        </svg>
        <ArtistTile artist={artist ?? { id: stage.id, name: stage.name, image: '' }} size={44} shape="circle" />
        {live ? <span className="st-bubble__live" aria-hidden="true" /> : null}
      </div>
      <div className="st-bubble__label">
        {playing ? <EqBars size={10} /> : null}
        <span className="truncate">{stage.name}</span>
      </div>
    </div>
  );
}
