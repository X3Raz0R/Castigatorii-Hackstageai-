import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { cx } from './cx';
import { haptic } from './haptics';
import { spring } from './motion';

export interface TabBarItem<T extends string> {
  id: T;
  label: string;
  /** Icon element; it receives `currentColor`. */
  icon: ReactNode;
  /** Unread count; 0 hides the badge. */
  badge?: number;
}

export interface TabBarProps<T extends string> {
  items: ReadonlyArray<TabBarItem<T>>;
  value: T;
  onChange(id: T): void;
  /** Pressing the tab that is already active (scroll to top, recentre the map). */
  onReselect?: (id: T) => void;
  label?: string;
  className?: string;
}

/** Floating glass pill. Position it with the wrapper class; it does not position itself. */
export function TabBar<T extends string>({ items, value, onChange, onReselect, label = 'Tabs', className }: TabBarProps<T>) {
  const index = Math.max(
    0,
    items.findIndex((i) => i.id === value),
  );
  return (
    <nav className={cx('nb-tabbar glass', className)} aria-label={label}>
      <div className="nb-tabbar__track" role="tablist">
        <motion.span
          className="nb-tabbar__thumb"
          style={{ width: `${100 / items.length}%` }}
          initial={false}
          animate={{ x: `${index * 100}%` }}
          transition={spring}
          aria-hidden="true"
        >
          <span className="nb-tabbar__thumb-fill" />
        </motion.span>
        {items.map((item) => {
          const selected = item.id === value;
          const badge = item.badge ?? 0;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={badge > 0 ? `${item.label}, ${badge}` : item.label}
              className={cx('nb-tabbar__item', selected && 'is-selected')}
              onClick={() => {
                haptic('selection');
                if (selected) onReselect?.(item.id);
                else onChange(item.id);
              }}
            >
              <span className="nb-tabbar__icon">
                {item.icon}
                {badge > 0 ? (
                  <span className="nb-badge nb-tabbar__badge t-num" aria-hidden="true">
                    {badge > 99 ? '99+' : badge}
                  </span>
                ) : null}
              </span>
              <span className="nb-tabbar__label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
