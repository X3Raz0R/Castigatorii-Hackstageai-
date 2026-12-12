import type { CSSProperties } from 'react';
import type { Artist } from '@shared/contracts';
import { artistHue } from '@/data/lineup';
import { cx, initialsOf } from '@/ui';
import './stage.css';

export interface ArtistTileProps {
  artist: Pick<Artist, 'id' | 'name' | 'image'>;
  /** Edge length in px. */
  size?: number;
  shape?: 'circle' | 'square';
  className?: string;
}

/**
 * An artist's picture. The demo ships no photos of real people, so this is a
 * generated monogram: initials on a tile whose hue is derived from the id.
 */
export function ArtistTile({ artist, size = 40, shape = 'square', className }: ArtistTileProps) {
  const style = { '--st-size': `${size}px`, '--st-hue': String(artistHue(artist.id)) } as CSSProperties;
  return (
    <span className={cx('st-tile', `st-tile--${shape}`, className)} style={style} aria-hidden="true">
      {artist.image ? <img src={artist.image} alt="" draggable={false} /> : initialsOf(artist.name)}
    </span>
  );
}
