import { cx } from '@/ui';
import './stage.css';

export interface EqBarsProps {
  /** Animated while true; three low, still bars otherwise. */
  playing?: boolean;
  /** Height in px. */
  size?: number;
  className?: string;
}

/** Equalizer bars in `currentColor`. Decorative: pair it with text or an aria-label. */
export function EqBars({ playing = true, size = 12, className }: EqBarsProps) {
  return (
    <span className={cx('st-eq', playing && 'is-playing', className)} style={{ height: size }} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
