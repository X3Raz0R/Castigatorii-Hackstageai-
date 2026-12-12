import type { ReactNode } from 'react';
import { cx } from './cx';
import { Spinner } from './Spinner';

export interface EmptyStateProps {
  /** A lucide icon element, e.g. `<Users />`. */
  icon?: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  /** Usually a `<Button>` ("Retry", "Add a friend"). */
  action?: ReactNode;
  /** `error` tints the icon; `offline` is calm — offline is a state, not a failure. */
  tone?: 'default' | 'error' | 'offline';
  /** Loading variant: spinner instead of the icon. */
  busy?: boolean;
  /** Less vertical padding, for use inside a Section or a short sheet. */
  compact?: boolean;
  className?: string;
}

/** The one component for "nothing here", "loading", "could not load" and "offline". */
export function EmptyState({ icon, title, body, action, tone = 'default', busy = false, compact = false, className }: EmptyStateProps) {
  return (
    <div
      className={cx('nb-empty', `nb-empty--${tone}`, compact && 'nb-empty--compact', className)}
      role={tone === 'error' ? 'alert' : 'status'}
      aria-busy={busy || undefined}
    >
      {busy ? (
        <span className="nb-empty__icon">
          <Spinner size={24} />
        </span>
      ) : icon ? (
        <span className="nb-empty__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <p className="nb-empty__title t-headline">{title}</p>
      {body ? <p className="nb-empty__body t-callout">{body}</p> : null}
      {action ? <div className="nb-empty__action">{action}</div> : null}
    </div>
  );
}
