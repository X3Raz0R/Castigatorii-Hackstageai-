import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { createPortal } from 'react-dom';
import { animate, motion, useMotionValue, usePresence, useReducedMotion } from 'motion/react';
import { ChevronLeft, X } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { useUi } from '@/state/ui';
import { cx } from './cx';
import { pushDismiss } from './dismiss';
import { EmbeddedContext } from './embedded';
import { IconButton } from './IconButton';
import { reducedTween, springFirm } from './motion';
import { uiStrings } from './strings';

export interface ScreenProps {
  children: ReactNode;
  /** Shown large at the top of the content and compact in the bar once scrolled. */
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Set false for a compact bar title only. Defaults to true when there is a `title` and no `center`. */
  largeTitle?: boolean;
  /** Replaces the compact title (e.g. avatar + name in a conversation). */
  center?: ReactNode;
  /** Bar actions on the right (IconButtons). */
  right?: ReactNode;
  /** Defaults to popping the overlay stack (`useUi.close()`). */
  onBack?: () => void;
  hideBack?: boolean;
  /** Pinned under the content (message composer, primary action). Gets the bottom safe area. */
  footer?: ReactNode;
  /** `false`: children fill the screen and manage their own layout (camera, call). */
  scroll?: boolean;
  /** 16 pt side margins around the content. */
  padded?: boolean;
  /** Content runs edge to edge under a transparent bar with glass buttons (camera, video). */
  immersive?: boolean;
  /** `push` slides in from the right with a back chevron; `cover` rises from the bottom with a close X. */
  variant?: 'push' | 'cover';
  /**
   * Lay out inline instead of as an overlay. Defaults to true for the outermost
   * Screen inside a tab of the shell, false everywhere else.
   */
  embedded?: boolean;
  scrollRef?: Ref<HTMLDivElement>;
  ariaLabel?: string;
  className?: string;
}

const COLLAPSE_AT = 34;

export function Screen({
  children,
  title,
  subtitle,
  largeTitle,
  center,
  right,
  onBack,
  hideBack = false,
  footer,
  scroll = true,
  padded = true,
  immersive = false,
  variant = 'push',
  embedded,
  scrollRef,
  ariaLabel,
  className,
}: ScreenProps) {
  const t = useStrings(uiStrings);
  const inTab = useContext(EmbeddedContext);
  const isEmbedded = embedded ?? inTab;
  const large = (largeTitle ?? (title != null && center == null)) && scroll && !immersive;
  const [collapsed, setCollapsed] = useState(false);

  const back = useCallback(() => {
    (onBack ?? useUi.getState().close)();
  }, [onBack]);

  const largeTitleBlock = large ? (
    <div className="nb-screen__large">
      <div className="nb-screen__large-text">
        <h1 className="t-large-title">{title}</h1>
        {subtitle != null ? <p className="t-callout t-2">{subtitle}</p> : null}
      </div>
      {isEmbedded && right ? <div className="nb-screen__actions">{right}</div> : null}
    </div>
  ) : null;

  const body = scroll ? (
    <div
      ref={scrollRef}
      className="nb-screen__scroll scroll-y"
      onScroll={large && !isEmbedded ? (e) => setCollapsed(e.currentTarget.scrollTop > COLLAPSE_AT) : undefined}
    >
      {largeTitleBlock}
      <div className={cx('nb-screen__body', padded && 'is-padded', !footer && 'has-safe')}>{children}</div>
    </div>
  ) : (
    <div ref={scrollRef} className={cx('nb-screen__fill', padded && 'is-padded')}>
      {children}
    </div>
  );

  const foot = footer ? <div className={cx('nb-screen__foot', padded && 'is-padded')}>{footer}</div> : null;

  if (isEmbedded) {
    return (
      // Anything nested (a pushed sub-screen) is an overlay again.
      <EmbeddedContext value={false}>
        <div className={cx('nb-screen nb-screen--embedded', className)} aria-label={ariaLabel}>
          {!large && (title != null || right) ? (
            <div className="nb-screen__inline-bar">
              <div className="nb-screen__large-text">
                {title != null ? <h1 className="t-title truncate">{title}</h1> : null}
                {subtitle != null ? <p className="t-footnote t-2 truncate">{subtitle}</p> : null}
              </div>
              {right ? <div className="nb-screen__actions">{right}</div> : null}
            </div>
          ) : null}
          {body}
          {foot}
        </div>
      </EmbeddedContext>
    );
  }

  return (
    <OverlayFrame variant={variant} onBack={back} ariaLabel={ariaLabel} className={cx(immersive && 'nb-screen--immersive', className)}>
      <header className={cx('nb-screen__bar', (collapsed || !large) && !immersive && 'is-solid')}>
        <div className="nb-screen__side">
          {hideBack ? null : (
            <IconButton label={variant === 'cover' ? t.close : t.back} variant={immersive ? 'glass' : 'plain'} onClick={back}>
              {variant === 'cover' ? <X size={22} strokeWidth={2.4} /> : <ChevronLeft size={28} strokeWidth={2.2} />}
            </IconButton>
          )}
        </div>
        <div className="nb-screen__center">
          {center ??
            (title != null ? (
              <div className={cx('nb-screen__compact', large && !collapsed && 'is-hidden')} aria-hidden={large && !collapsed ? true : undefined}>
                <span className="t-headline truncate">{title}</span>
                {!large && subtitle != null ? <span className="t-footnote t-2 truncate">{subtitle}</span> : null}
              </div>
            ) : null)}
        </div>
        <div className="nb-screen__side nb-screen__side--right">{right}</div>
      </header>
      {body}
      {foot}
    </OverlayFrame>
  );
}

interface OverlayFrameProps {
  children: ReactNode;
  variant: 'push' | 'cover';
  onBack(): void;
  ariaLabel?: string;
  className?: string;
}

/** The sliding full-screen surface: portal, enter/exit travel, back-button registration, focus. */
function OverlayFrame({ children, variant, onBack, ariaLabel, className }: OverlayFrameProps) {
  const [isPresent, safeToRemove] = usePresence();
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const horizontal = variant === 'push';
  const offset = useMotionValue(horizontal ? window.innerWidth : window.innerHeight);
  const fade = useMotionValue(reduced ? 0 : 1);

  const backRef = useRef(onBack);
  backRef.current = onBack;

  useLayoutEffect(() => {
    if (!isPresent) return;
    if (reduced) {
      // No travel: cross-fade in place.
      offset.set(0);
      const controls = animate(fade, 1, reducedTween);
      return () => controls.stop();
    }
    const controls = animate(offset, 0, springFirm);
    return () => controls.stop();
  }, [isPresent, reduced, offset, fade]);

  useEffect(() => {
    if (isPresent) return;
    const size = horizontal ? window.innerWidth : window.innerHeight;
    const controls = reduced ? animate(fade, 0, reducedTween) : animate(offset, size, springFirm);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      safeToRemove?.();
    };
    controls.then(finish);
    const timer = setTimeout(finish, 700);
    return () => clearTimeout(timer);
  }, [isPresent]);

  useEffect(() => {
    if (!isPresent) return;
    return pushDismiss(() => backRef.current());
  }, [isPresent]);

  useEffect(() => {
    const el = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (previous?.isConnected && (!active || active === document.body || el?.contains(active))) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  return createPortal(
    <motion.div
      ref={ref}
      className={cx('nb-screen nb-screen--overlay', className)}
      // Deaf while leaving: a double tap on back must not close the screen below as well.
      style={{ ...(horizontal ? { x: offset } : { y: offset }), opacity: fade, pointerEvents: isPresent ? 'auto' : 'none' }}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      tabIndex={-1}
    >
      {children}
    </motion.div>,
    document.body,
  );
}
