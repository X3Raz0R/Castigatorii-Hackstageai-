import type { CSSProperties, ReactNode } from 'react';
import { cx } from './cx';
import { haptic } from './haptics';

export type ChipTone = 'neutral' | 'accent' | 'me' | 'live' | 'ok' | 'warn';

export interface ChipProps {
  children?: ReactNode;
  icon?: ReactNode;
  tone?: ChipTone;
  /** Filled state for filter chips. */
  selected?: boolean;
  /** Glass background for chips floating over the map or video. */
  glass?: boolean;
  /** Leading status dot: `true` uses the tone colour, a string is any CSS colour (stage/gate colours). */
  dot?: boolean | string;
  /** Pulses the dot (live indicators). */
  pulse?: boolean;
  size?: 'sm' | 'md';
  /** Makes the chip a button. */
  onPress?: () => void;
  ariaLabel?: string;
  className?: string;
}

export function Chip({
  children,
  icon,
  tone = 'neutral',
  selected = false,
  glass = false,
  dot = false,
  pulse = false,
  size = 'md',
  onPress,
  ariaLabel,
  className,
}: ChipProps) {
  const cls = cx(
    'nb-chip',
    `nb-chip--${tone}`,
    `nb-chip--${size}`,
    selected && 'is-selected',
    glass && 'glass',
    onPress && 'nb-chip--press',
    className,
  );
  const body = (
    <>
      {dot ? (
        <span
          className={cx('nb-chip__dot', pulse && 'is-pulsing')}
          style={typeof dot === 'string' ? ({ '--dot': dot } as CSSProperties) : undefined}
          aria-hidden="true"
        />
      ) : null}
      {icon ? <span className="nb-chip__icon">{icon}</span> : null}
      {children != null ? <span className="nb-chip__label truncate">{children}</span> : null}
    </>
  );
  if (onPress) {
    return (
      <button
        type="button"
        className={cls}
        aria-label={ariaLabel}
        aria-pressed={selected || undefined}
        onClick={() => {
          haptic('light');
          onPress();
        }}
      >
        {body}
      </button>
    );
  }
  return (
    <span className={cls} aria-label={ariaLabel}>
      {body}
    </span>
  );
}
