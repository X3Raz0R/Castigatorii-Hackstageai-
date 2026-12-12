import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cx } from './cx';
import { haptic } from './haptics';

export interface ListRowProps {
  /** Avatar, icon tile… */
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Secondary text on the right ("English", "2 min"). */
  value?: ReactNode;
  /** Control on the right (Switch, Button, badge). */
  trailing?: ReactNode;
  /** Disclosure chevron; defaults to true when `onPress` is set and there is no `trailing`. */
  chevron?: boolean;
  onPress?: () => void;
  tone?: 'default' | 'accent' | 'destructive';
  disabled?: boolean;
  className?: string;
}

export function ListRow({
  leading,
  title,
  subtitle,
  value,
  trailing,
  chevron,
  onPress,
  tone = 'default',
  disabled = false,
  className,
}: ListRowProps) {
  const showChevron = chevron ?? (!!onPress && !trailing && tone === 'default');
  const cls = cx('nb-row', `nb-row--${tone}`, onPress && 'nb-row--press', disabled && 'is-disabled', className);
  const body = (
    <>
      {leading ? <span className="nb-row__leading">{leading}</span> : null}
      <span className="nb-row__text">
        <span className="nb-row__title t-body truncate">{title}</span>
        {subtitle ? <span className="nb-row__subtitle t-footnote truncate">{subtitle}</span> : null}
      </span>
      {value != null ? <span className="nb-row__value t-body t-num truncate">{value}</span> : null}
      {trailing ? <span className="nb-row__trailing">{trailing}</span> : null}
      {showChevron ? <ChevronRight className="nb-row__chevron" size={18} strokeWidth={2.4} aria-hidden="true" /> : null}
    </>
  );
  // A row that holds its own control (Switch) stays a div: nesting buttons is invalid HTML.
  if (onPress && !trailing) {
    return (
      <button
        type="button"
        className={cls}
        disabled={disabled}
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
    <div
      className={cls}
      onClick={
        onPress && !disabled
          ? () => {
              haptic('light');
              onPress();
            }
          : undefined
      }
      aria-disabled={disabled || undefined}
    >
      {body}
    </div>
  );
}
