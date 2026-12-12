import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { cx } from './cx';
import { haptic } from './haptics';
import { spring } from './motion';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  /** Used when `label` is not plain text. */
  ariaLabel?: string;
}

export interface SegmentedProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange(value: T): void;
  /** Names the group for screen readers. */
  label: string;
  /** `glass` for floating over the map. */
  variant?: 'fill' | 'glass';
  size?: 'sm' | 'md';
  block?: boolean;
  className?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  variant = 'fill',
  size = 'md',
  block = true,
  className,
}: SegmentedProps<T>) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx(
        'nb-seg',
        `nb-seg--${size}`,
        variant === 'glass' && 'nb-seg--glass glass',
        block && 'nb-seg--block',
        className,
      )}
    >
      {/* Equal-width segments, so the thumb only needs an x offset — no layout projection. */}
      <div className="nb-seg__track">
        <motion.span
          className="nb-seg__thumb"
          style={{ width: `${100 / options.length}%` }}
          initial={false}
          animate={{ x: `${index * 100}%` }}
          transition={spring}
          aria-hidden="true"
        />
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={o.ariaLabel}
              className={cx('nb-seg__item', selected && 'is-selected')}
              onClick={() => {
                if (selected) return;
                haptic('selection');
                onChange(o.value);
              }}
            >
              {o.icon}
              {o.label != null ? <span className="truncate">{o.label}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
