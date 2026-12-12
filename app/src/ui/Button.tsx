import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import type { HTMLMotionProps } from 'motion/react';
import { cx } from './cx';
import { haptic } from './haptics';
import { PRESS_SCALE, spring } from './motion';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  children?: ReactNode;
  variant?: ButtonVariant;
  /** sm 36 (hit area still 44), md 44, lg 52. */
  size?: ButtonSize;
  /** Shows a spinner, keeps the width, blocks presses. */
  busy?: boolean;
  /** Leading icon (a lucide icon element). */
  icon?: ReactNode;
  iconRight?: ReactNode;
  /** Full width. */
  block?: boolean;
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  busy = false,
  icon,
  iconRight,
  block = false,
  disabled,
  className,
  onClick,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <motion.button
      type={type}
      className={cx('nb-btn', `nb-btn--${variant}`, `nb-btn--${size}`, block && 'nb-btn--block', className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      whileTap={{ scale: PRESS_SCALE }}
      transition={spring}
      onClick={(e) => {
        haptic(variant === 'destructive' ? 'medium' : 'light');
        onClick?.(e);
      }}
      {...rest}
    >
      <span className="nb-btn__content">
        {icon ? <span className="nb-btn__icon">{icon}</span> : null}
        {children != null && children !== false ? <span className="nb-btn__label">{children}</span> : null}
        {iconRight ? <span className="nb-btn__icon">{iconRight}</span> : null}
      </span>
      {busy ? (
        <span className="nb-btn__busy">
          <Spinner size={size === 'sm' ? 16 : 20} />
        </span>
      ) : null}
    </motion.button>
  );
}
