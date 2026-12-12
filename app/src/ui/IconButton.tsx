import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import type { HTMLMotionProps } from 'motion/react';
import { cx } from './cx';
import { haptic } from './haptics';
import { spring } from './motion';
import { Spinner } from './Spinner';

export type IconButtonVariant = 'glass' | 'filled' | 'plain' | 'accent' | 'destructive';

export interface IconButtonProps extends Omit<HTMLMotionProps<'button'>, 'children' | 'aria-label'> {
  /** Required: icon buttons have no visible text. */
  label: string;
  children: ReactNode;
  variant?: IconButtonVariant;
  /** Visual diameter; the hit area never drops below 44. */
  size?: 32 | 36 | 44 | 56 | 64;
  busy?: boolean;
  /** Small count bubble; 0 hides it. */
  badge?: number;
  /** Toggled state for toolbar buttons (mute, camera off…). */
  active?: boolean;
}

export function IconButton({
  label,
  children,
  variant = 'glass',
  size = 44,
  busy = false,
  badge = 0,
  active,
  disabled,
  className,
  onClick,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <motion.button
      type={type}
      className={cx('nb-iconbtn', `nb-iconbtn--${variant}`, active && 'is-active', className)}
      style={{ width: size, height: size }}
      aria-label={label}
      aria-pressed={active}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      whileTap={{ scale: 0.92 }}
      transition={spring}
      onClick={(e) => {
        haptic('light');
        onClick?.(e);
      }}
      {...rest}
    >
      {busy ? <Spinner size={Math.round(size * 0.45)} /> : children}
      {badge > 0 ? (
        <span className="nb-badge nb-iconbtn__badge t-num" aria-hidden="true">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </motion.button>
  );
}
