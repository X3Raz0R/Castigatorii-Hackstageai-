import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { animate, motion, useMotionValue, usePresence, useReducedMotion, useTransform } from 'motion/react';
import { X } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { useUi } from '@/state/ui';
import { cx } from './cx';
import { pushDismiss } from './dismiss';
import { haptic } from './haptics';
import { reducedTween, spring, springFirm } from './motion';
import { CLOSE, pickStop, releaseVelocity, resolveDetents, rubber } from './sheetMath';
import type { Detent, Sample } from './sheetMath';
import { uiStrings } from './strings';
import { useViewportHeight } from './useViewport';

export type { Detent } from './sheetMath';

export interface SheetProps {
  children: ReactNode;
  /**
   * Resting heights, e.g. `['40%', '92%']`. `'auto'` (the default) hugs the content.
   * Content scrolls only at the tallest detent; below it a drag moves the sheet.
   */
  detents?: readonly Detent[];
  /** Index into the (ascending) detents to open at. */
  initialDetent?: number;
  /** Defaults to popping the overlay stack (`useUi.close()`). */
  onClose?: () => void;
  onDetentChange?: (index: number) => void;
  /** Title row with a close button. */
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Replaces the title row; stays pinned above the scrolling content. */
  header?: ReactNode;
  /** Pinned under the content (primary action, composer). Gets the bottom safe area. */
  footer?: ReactNode;
  /** Swipe down / backdrop tap / back button close it. */
  dismissible?: boolean;
  /** `false`: no backdrop, and whatever is behind (the map) stays interactive. */
  modal?: boolean;
  /** 16 pt side margins around the content. */
  padded?: boolean;
  /** Needed when there is no `title`. */
  ariaLabel?: string;
  className?: string;
}

const DEFAULT_DETENTS: readonly Detent[] = ['auto'];
const SLOP = 6;

type Mode = 'undecided' | 'sheet' | 'scroll' | 'ignore';

interface Gesture {
  mode: Mode;
  startX: number;
  startY: number;
  anchorY: number;
  baseY: number;
  lastY: number;
  moved: boolean;
  /** The browser owns this gesture as a native scroll; we can follow it but not cancel it. */
  native: boolean;
  scroller: HTMLElement | null;
  samples: Sample[];
}

/** Nearest ancestor (below the panel) that can actually scroll vertically right now. */
function findScroller(from: EventTarget | null, panel: HTMLElement): HTMLElement | null {
  let el = from instanceof Element ? from : null;
  while (el && el !== panel) {
    if (el instanceof HTMLElement && el.scrollHeight > el.clientHeight + 1) {
      const oy = getComputedStyle(el).overflowY;
      if (oy === 'auto' || oy === 'scroll') return el;
    }
    el = el.parentElement;
  }
  return null;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Sheet({
  children,
  detents = DEFAULT_DETENTS,
  initialDetent = 0,
  onClose,
  onDetentChange,
  title,
  subtitle,
  header,
  footer,
  dismissible = true,
  modal = true,
  padded = true,
  ariaLabel,
  className,
}: SheetProps) {
  const t = useStrings(uiStrings);
  const titleId = useId();
  const [isPresent, safeToRemove] = usePresence();
  const reduced = useReducedMotion();
  const viewport = useViewportHeight();

  const panelRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);

  // ── heights ──
  const detentsKey = detents.join('|');
  const needsAuto = detents.includes('auto');
  const [natural, setNatural] = useState(0);
  const heights = useMemo(() => resolveDetents(detents, viewport, natural), [detentsKey, viewport, natural]);
  const ready = heights.length > 0 && (!needsAuto || natural > 0);
  const panelH = heights[heights.length - 1] ?? 0;
  const closedY = panelH + 32; // clears the shadow
  const [index, setIndex] = useState(initialDetent);
  const idx = Math.max(0, Math.min(index, heights.length - 1));
  const atTop = idx === heights.length - 1;
  const [snapTick, setSnapTick] = useState(0);

  // Starts far off-screen; the first snap effect places it just below the fold.
  const y = useMotionValue(10_000);
  const dragging = useRef(false);
  const entered = useRef(false);
  const velocity = useRef(0); // px/s, handed to the next spring
  const suppressClick = useRef(false);

  const close = useCallback(() => {
    (onClose ?? useUi.getState().close)();
  }, [onClose]);

  // Latest values for the long-lived gesture listeners.
  const live = useRef({ heights, panelH, closedY, idx, dismissible, close, onDetentChange });
  live.current = { heights, panelH, closedY, idx, dismissible, close, onDetentChange };

  // ── measure natural height for 'auto' ──
  useLayoutEffect(() => {
    if (!needsAuto) return;
    const parts = [topRef.current, innerRef.current, footRef.current].filter((el): el is HTMLDivElement => !!el);
    const read = () => {
      const total = parts.reduce((sum, el) => sum + el.offsetHeight, 0);
      setNatural((prev) => (Math.abs(prev - total) > 0.5 ? total : prev));
    };
    // Coalesce to one measurement per frame, so several content changes cannot
    // restart the detent spring more than once a frame.
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(read);
    };
    read();
    const ro = new ResizeObserver(measure);
    parts.forEach((el) => ro.observe(el));
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [needsAuto, !!footer]);

  // ── settle on the current detent (entrance, detent change, resize, release) ──
  const heightsKey = heights.join(',');
  useLayoutEffect(() => {
    if (!ready || !isPresent || dragging.current) return;
    if (!entered.current) {
      entered.current = true;
      y.set(closedY);
    }
    const target = panelH - heights[idx];
    const controls = animate(y, target, reduced ? reducedTween : { ...spring, velocity: velocity.current });
    velocity.current = 0;
    return () => controls.stop();
  }, [ready, isPresent, idx, heightsKey, snapTick, reduced]);

  // ── exit: slide out from wherever the finger left it, then let AnimatePresence unmount ──
  useEffect(() => {
    if (isPresent) return;
    const controls = animate(y, live.current.closedY, reduced ? reducedTween : { ...springFirm, velocity: velocity.current });
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      safeToRemove?.();
    };
    controls.then(finish);
    // Belt and braces: a stopped animation must never leave a ghost sheet mounted.
    const timer = setTimeout(finish, 700);
    return () => clearTimeout(timer);
  }, [isPresent]);

  const backdropOpacity = useTransform(y, (v) => {
    const { closedY: c, panelH: p, heights: h } = live.current;
    const lowest = p - (h[0] ?? 0);
    const range = c - lowest;
    return range > 0 ? Math.max(0, Math.min(1, (c - v) / range)) : 0;
  });

  // The footer is pinned to the panel's bottom edge, which is off-screen below the tallest
  // detent: counter-translate it so it stays visible, but let it leave with the sheet on close.
  const footerY = useTransform(y, (v) => {
    const { panelH: p, heights: h } = live.current;
    return -Math.max(0, Math.min(v, p - (h[0] ?? 0)));
  });

  useEffect(() => {
    if (ready) live.current.onDetentChange?.(idx);
  }, [idx, ready]);

  // ── back button / Escape ──
  useEffect(() => {
    if (!isPresent) return;
    return pushDismiss(() => {
      if (live.current.dismissible) live.current.close();
    });
  }, [isPresent]);

  // ── focus: move in on open, hand back on close ──
  useEffect(() => {
    if (!modal) return;
    const panel = panelRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (previous?.isConnected && (!active || active === document.body || panel?.contains(active))) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [modal]);

  const trapFocus = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!modal || e.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // ── drag: touch (non-passive so we can claim the gesture) and mouse ──
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    let g: Gesture | null = null;

    const takeOver = (s: Gesture, py: number) => {
      s.mode = 'sheet';
      s.anchorY = py;
      s.baseY = y.get();
      s.samples = [];
      dragging.current = true;
      y.stop();
    };

    const begin = (px: number, py: number, target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      const opted = el?.closest('[data-sheet-no-drag], input[type="range"]');
      g = {
        mode: opted ? 'ignore' : 'undecided',
        startX: px,
        startY: py,
        anchorY: py,
        baseY: y.get(),
        lastY: py,
        moved: false,
        native: false,
        scroller: findScroller(target, panel),
        samples: [],
      };
    };

    const move = (px: number, py: number, ev: Event) => {
      const s = g;
      if (!s || s.mode === 'ignore') return;
      const dx = px - s.startX;
      const dy = py - s.startY;

      if (s.mode === 'undecided') {
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          s.mode = 'ignore'; // horizontal: carousels, sliders, the map
          return;
        }
        // Content keeps the gesture unless it is already at its top and the finger pulls down.
        if (s.scroller && !(s.scroller.scrollTop <= 0 && dy > 0)) {
          s.mode = 'scroll';
          s.native = true;
        } else takeOver(s, py);
      }

      if (s.mode === 'scroll') {
        // Handoff mid-gesture: content reached its top and the finger keeps pulling down.
        if (s.scroller && s.scroller.scrollTop <= 0 && py > s.lastY) takeOver(s, py);
        else {
          s.lastY = py;
          return;
        }
      }

      if (ev.cancelable) ev.preventDefault();
      const { panelH: p, heights: h, dismissible: canClose } = live.current;
      const lowest = p - (h[0] ?? 0);
      let next = s.baseY + (py - s.anchorY);
      if (s.native && next <= s.baseY && py < s.lastY) {
        // Finger went back up past where the handoff started: give the gesture back to the content.
        y.set(s.baseY);
        s.mode = 'scroll';
        s.lastY = py;
        dragging.current = false;
        return;
      }
      if (next < 0) next = -rubber(-next);
      else if (!canClose && next > lowest) next = lowest + rubber(next - lowest);
      y.set(next);
      s.moved = true;
      s.lastY = py;
      s.samples.push({ t: performance.now(), y: py });
      if (s.samples.length > 8) s.samples.shift();
    };

    const end = () => {
      const s = g;
      g = null;
      if (!s) return;
      if (s.mode !== 'sheet') {
        // A handoff that was handed back may have left the sheet a hair off its detent.
        if (s.moved) setSnapTick((n) => n + 1);
        return;
      }
      dragging.current = false;
      if (s.moved) {
        // The click that follows a drag must not press whatever is under the finger.
        suppressClick.current = true;
        setTimeout(() => {
          suppressClick.current = false;
        }, 120);
      }
      const { panelH: p, heights: h, closedY: c, dismissible: canClose, idx: current } = live.current;
      const v = releaseVelocity(s.samples, performance.now());
      const stop = pickStop({ y: y.get(), velocity: v, stops: h.map((height) => p - height), closedY: c, dismissible: canClose });
      velocity.current = v * 1000;
      if (stop === CLOSE) {
        haptic('light');
        live.current.close();
      } else if (stop !== current) {
        haptic('selection');
        setIndex(stop);
      }
      // Always re-run the settle effect: same-detent releases and ignored closes spring back.
      setSnapTick((n) => n + 1);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        if (g?.mode === 'sheet') end();
        g = null;
        return;
      }
      begin(e.touches[0].clientX, e.touches[0].clientY, e.target);
    };
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch && e.touches.length === 1) move(touch.clientX, touch.clientY, e);
    };

    const onPointerMove = (e: PointerEvent) => move(e.clientX, e.clientY, e);
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      end();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      begin(e.clientX, e.clientY, e.target);
      // A mouse cannot scroll by dragging, so content never keeps the gesture.
      if (g) g.scroller = null;
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    };

    panel.addEventListener('touchstart', onTouchStart, { passive: true });
    panel.addEventListener('touchmove', onTouchMove, { passive: false });
    panel.addEventListener('touchend', end);
    panel.addEventListener('touchcancel', end);
    panel.addEventListener('pointerdown', onPointerDown);
    return () => {
      panel.removeEventListener('touchstart', onTouchStart);
      panel.removeEventListener('touchmove', onTouchMove);
      panel.removeEventListener('touchend', end);
      panel.removeEventListener('touchcancel', end);
      panel.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [y]);

  // Handle tap: step through the detents; a single-detent sheet closes.
  const onHandle = () => {
    if (suppressClick.current) return;
    if (heights.length > 1) {
      haptic('selection');
      setIndex((idx + 1) % heights.length);
    } else if (dismissible) close();
  };

  const showTitle = header == null && (title != null || subtitle != null);

  return createPortal(
    <div className={cx('nb-sheet', !modal && 'nb-sheet--passthrough')}>
      {modal ? (
        <motion.div
          className="nb-sheet__backdrop"
          style={{ opacity: backdropOpacity }}
          onClick={dismissible ? close : undefined}
          aria-hidden="true"
        />
      ) : null}
      <motion.div
        ref={panelRef}
        className={cx('nb-sheet__panel', className)}
        style={{ y, height: ready ? panelH : undefined }}
        role="dialog"
        aria-modal={modal || undefined}
        aria-label={ariaLabel}
        aria-labelledby={!ariaLabel && title != null && showTitle ? titleId : undefined}
        tabIndex={-1}
        onKeyDown={trapFocus}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
      >
        <div ref={topRef} className="nb-sheet__top">
          <button type="button" className="nb-sheet__handle" aria-label={heights.length > 1 ? t.resize : t.close} onClick={onHandle}>
            <span />
          </button>
          {header}
          {showTitle ? (
            <div className="nb-sheet__titlebar">
              <div className="nb-sheet__titles">
                {title != null ? (
                  <h2 id={titleId} className="t-title truncate">
                    {title}
                  </h2>
                ) : null}
                {subtitle != null ? <p className="t-footnote t-2 truncate">{subtitle}</p> : null}
              </div>
              {dismissible ? (
                <button type="button" className="nb-sheet__close" aria-label={t.close} onClick={close}>
                  <X size={16} strokeWidth={2.8} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className={cx('nb-sheet__scroll scroll-y', atTop && 'is-top')}>
          <div ref={innerRef} className={cx('nb-sheet__inner', padded && 'is-padded', !footer && 'has-safe')}>
            {children}
          </div>
        </div>
        {footer ? (
          <motion.div ref={footRef} className={cx('nb-sheet__foot', padded && 'is-padded')} style={{ y: footerY }}>
            {footer}
          </motion.div>
        ) : null}
      </motion.div>
    </div>,
    document.body,
  );
}
