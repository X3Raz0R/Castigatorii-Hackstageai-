import { cx } from './cx';

export interface SpinnerProps {
  /** Diameter in px. */
  size?: number;
  /** Accessible label; omit when a parent already announces the busy state. */
  label?: string;
  className?: string;
}

const SPOKES = [0, 1, 2, 3, 4, 5, 6, 7];

/** iOS-style activity indicator. Inherits `currentColor`. */
export function Spinner({ size = 20, label, className }: SpinnerProps) {
  return (
    <span
      className={cx('nb-spinner', className)}
      style={{ width: size, height: size }}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg className="nb-spinner__spokes" viewBox="0 0 24 24" width={size} height={size}>
        {SPOKES.map((i) => (
          <rect
            key={i}
            x="11"
            y="2"
            width="2"
            height="6"
            rx="1"
            fill="currentColor"
            opacity={0.18 + (i / 7) * 0.82}
            transform={`rotate(${i * 45} 12 12)`}
          />
        ))}
      </svg>
    </span>
  );
}
