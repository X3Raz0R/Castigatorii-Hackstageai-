import type { ReactNode } from 'react';
import { cx } from './cx';

export interface SectionProps {
  /** Small uppercase header above the group. */
  title?: ReactNode;
  /** Right side of the header row (a count, a "See all" button). */
  action?: ReactNode;
  /** Explanatory footnote under the group. */
  footer?: ReactNode;
  children: ReactNode;
  /** `grouped` (default) = one raised container with inset separators; `plain` = no container. */
  variant?: 'grouped' | 'plain';
  className?: string;
}

/** iOS inset-grouped list section. Put `ListRow`s (or anything) inside. */
export function Section({ title, action, footer, children, variant = 'grouped', className }: SectionProps) {
  return (
    <section className={cx('nb-section', className)}>
      {title || action ? (
        <div className="nb-section__head">
          {title ? <h3 className="nb-section__title t-caption">{title}</h3> : <span />}
          {action ? <div className="nb-section__action">{action}</div> : null}
        </div>
      ) : null}
      <div className={cx('nb-section__body', variant === 'grouped' && 'nb-section__body--grouped r-20')}>{children}</div>
      {footer ? <p className="nb-section__foot t-footnote">{footer}</p> : null}
    </section>
  );
}
