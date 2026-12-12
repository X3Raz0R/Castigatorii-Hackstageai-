import type { CSSProperties } from 'react';
import { cx } from './cx';
import { initialsOf } from './format';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type AvatarStatus = 'online' | 'stale' | 'none';

const PX: Record<AvatarSize, number> = { xs: 24, sm: 32, md: 44, lg: 64, xl: 96 };

export interface AvatarProps {
  name: string;
  /** Data URL (or any image URL). Empty string falls back to initials. */
  photo?: string;
  /** 0–359; colours the ring and the initials fallback. */
  hue?: number;
  size?: AvatarSize | number;
  /** `online` = fresh location, `stale` = last seen a while ago. */
  status?: AvatarStatus;
  /** Hue ring around the photo (map bubbles, profile header). */
  ring?: boolean;
  className?: string;
}

export function Avatar({ name, photo = '', hue = 20, size = 'md', status = 'none', ring = false, className }: AvatarProps) {
  const px = typeof size === 'number' ? size : PX[size];
  const style = { '--av': `${px}px`, '--av-hue': String(Math.round(hue) % 360) } as CSSProperties;
  return (
    <span
      className={cx('nb-avatar', ring && 'nb-avatar--ring', status === 'stale' && 'is-stale', className)}
      style={style}
      role="img"
      aria-label={name}
    >
      <span className="nb-avatar__face">
        {photo ? (
          <img src={photo} alt="" draggable={false} />
        ) : (
          <span className="nb-avatar__initials" aria-hidden="true">
            {initialsOf(name)}
          </span>
        )}
      </span>
      {status !== 'none' ? <span className={cx('nb-avatar__dot', `nb-avatar__dot--${status}`)} aria-hidden="true" /> : null}
    </span>
  );
}
