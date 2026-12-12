import { motion } from 'motion/react';
import { cx } from './cx';
import { haptic } from './haptics';
import { spring } from './motion';

export interface SwitchProps {
  checked: boolean;
  onChange(checked: boolean): void;
  /** Accessible name; required unless the switch sits in a ListRow (pass the row title). */
  label: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onChange, label, disabled = false, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx('nb-switch', checked && 'is-on', className)}
      onClick={(e) => {
        // Inside a pressable ListRow the row must not toggle a second time.
        e.stopPropagation();
        haptic('selection');
        onChange(!checked);
      }}
    >
      <span className="nb-switch__track">
        <motion.span className="nb-switch__thumb" initial={false} animate={{ x: checked ? 20 : 0 }} transition={spring} />
      </span>
    </button>
  );
}
