/**
 * The signature transition between the two faces (brief §2.2). Both layers stay
 * mounted. The lower one fills the screen; the upper one shows through a circle
 * in its corner (map: top left, camera: bottom right). Pulling the circle grows
 * it under the finger; past 38% of the screen diagonal, or with a flick, it
 * opens all the way, the layers swap, and the other corner gets its own circle.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { animate, useMotionValue, useReducedMotion } from 'motion/react';
import { ArrowDownRight, ArrowUpLeft } from 'lucide-react';
import { mapReveal } from '@/state/map';
import { useUi } from '@/state/ui';
import type { Face } from '@/state/ui';
import { haptic, spring } from '@/ui';
import { CORNER_PX, flickSpeed, pulledRadius, shouldOpen } from './cornerMath';
import type { PullSample } from './cornerMath';
import './corner.css';

export interface CornerRevealProps {
  camera: ReactNode;
  map: ReactNode;
}

const REDUCED_S = 0.2;
const TAP_SLOP = 6;

export function CornerReveal({ camera, map }: CornerRevealProps) {
  const face = useUi((s) => s.face);
  /** The face that fills the screen right now; `face` runs ahead of it while a circle opens. */
  const [shown, setShown] = useState<Face>(face);
  const [moving, setMoving] = useState(false);
  const reduced = useReducedMotion() ?? false;
  const r = useMotionValue(CORNER_PX);

  const root = useRef<HTMLDivElement>(null);
  const layers = useRef<Record<Face, HTMLDivElement | null>>({ camera: null, map: null });
  const rim = useRef<SVGCircleElement>(null);
  const shade = useRef<SVGCircleElement>(null);
  const size = useRef({ w: 375, h: 812, diag: 894 });
  const velocity = useRef(0);
  const pull = useRef<{ id: number; from: number; r0: number; moved: boolean; samples: PullSample[] } | null>(null);
  const swallowClick = useRef(false);
  /** A circle is on its way to full screen. */
  const opening = useRef(false);

  const top: Face = shown === 'camera' ? 'map' : 'camera';

  /** Puts the current radius on screen. Runs every frame, touches no React state. */
  const paint = useCallback(
    (radius: number) => {
      const { w, h, diag } = size.current;
      const [cx, cy] = top === 'map' ? [0, 0] : [w, h];
      const el = layers.current[top];
      if (el) el.style.clipPath = `circle(${Math.max(0, radius).toFixed(1)}px at ${cx}px ${cy}px)`;
      const open = Math.max(0, Math.min(1, (radius - CORNER_PX) / (diag - CORNER_PX)));
      for (const c of [rim.current, shade.current]) {
        c?.setAttribute('cx', String(cx));
        c?.setAttribute('cy', String(cy));
        c?.setAttribute('r', Math.max(0, radius).toFixed(1));
      }
      // The rim thickens like a portal while it travels.
      rim.current?.setAttribute('stroke-width', (2 + Math.sin(Math.min(1, open * 1.6) * Math.PI) * 4).toFixed(2));
      const settled = Math.abs(radius - CORNER_PX) < 0.5 && !pull.current;
      mapReveal.set(top === 'map' ? open : 1 - open, settled || radius < CORNER_PX);
    },
    [top],
  );

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = (): void => {
      const { clientWidth: w, clientHeight: h } = el;
      size.current = { w, h, diag: Math.hypot(w, h) };
      paint(r.get());
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [paint, r]);

  // Before the swap effect below: its first jump must already reach the new layer's paint.
  useLayoutEffect(() => r.on('change', paint), [r, paint]);

  // After a swap the lower layer is whole again and the other corner's circle springs out.
  useLayoutEffect(() => {
    const below = layers.current[shown];
    if (below) {
      below.style.clipPath = 'none';
      below.style.opacity = '1';
    }
    const above = layers.current[top];
    if (above) above.style.opacity = '1';
    if (r.get() === CORNER_PX) {
      paint(CORNER_PX);
      return;
    }
    r.jump(0);
    paint(0);
    const controls = animate(r, CORNER_PX, reduced ? { duration: 0 } : spring);
    return () => controls.stop();
  }, [shown, top, paint, r, reduced]);

  const settle = useCallback(() => {
    setMoving(false);
    animate(r, CORNER_PX, reduced ? { duration: 0 } : spring);
  }, [r, reduced]);

  // `face` is the truth: a tap, a finished pull, the back button or a deep link all just set it.
  useEffect(() => {
    if (face === shown) {
      // Called back before the circle had opened all the way: fold it up again.
      if (!opening.current) return;
      opening.current = false;
      const half = layers.current[top];
      if (half) half.style.opacity = '1';
      paint(r.get());
      settle();
      return;
    }
    opening.current = true;
    if (pull.current) {
      // Back button with a finger still on the circle: the finger no longer counts.
      pull.current = null;
      swallowClick.current = true;
    }
    setMoving(true);
    const done = (): void => {
      opening.current = false;
      setMoving(false);
      setShown(face);
    };
    const above = layers.current[top];
    if (reduced && above) {
      above.style.opacity = '0';
      above.style.clipPath = 'none';
      mapReveal.set(face === 'map' ? 1 : 0, false);
      const fade = animate(0, 1, {
        duration: REDUCED_S,
        ease: 'linear',
        onUpdate: (v) => {
          above.style.opacity = String(v);
        },
        onComplete: done,
      });
      return () => fade.stop();
    }
    const { diag } = size.current;
    let finished = false;
    const controls = animate(r, diag * 1.06, { ...spring, velocity: velocity.current });
    velocity.current = 0;
    const off = r.on('change', (v) => {
      if (finished || v < diag) return;
      finished = true;
      controls.stop();
      done();
    });
    return () => {
      off();
      controls.stop();
    };
  }, [face, shown, top, r, reduced, paint, settle]);

  const reach = (e: ReactPointerEvent): number => {
    const box = root.current?.getBoundingClientRect();
    const { w, h } = size.current;
    const x = e.clientX - (box?.left ?? 0);
    const y = e.clientY - (box?.top ?? 0);
    return top === 'map' ? Math.hypot(x, y) : Math.hypot(w - x, h - y);
  };

  const onDown = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    if (face !== shown || pull.current || e.button > 0) return;
    r.stop();
    e.currentTarget.setPointerCapture(e.pointerId);
    pull.current = { id: e.pointerId, from: reach(e), r0: r.get(), moved: false, samples: [] };
  };
  const onMove = (e: ReactPointerEvent): void => {
    const p = pull.current;
    if (!p || p.id !== e.pointerId) return;
    const at = reach(e);
    if (!p.moved) {
      if (Math.abs(at - p.from) < TAP_SLOP) return;
      p.moved = true;
      p.from = at; // no jump when the pull starts
      setMoving(true);
    }
    p.samples.push({ t: e.timeStamp, d: at });
    if (p.samples.length > 12) p.samples.shift();
    r.set(pulledRadius(p.r0, at - p.from));
  };
  /** The click that ends a pull arrives right after it. */
  const releaseClick = (): void => {
    setTimeout(() => {
      swallowClick.current = false;
    }, 80);
  };
  const onUp = (e: ReactPointerEvent): void => {
    const p = pull.current;
    if (!p) releaseClick();
    if (!p || p.id !== e.pointerId) return;
    pull.current = null;
    if (!p.moved) {
      if (r.get() !== CORNER_PX) settle();
      return; // a plain tap: onClick opens it
    }
    swallowClick.current = true;
    releaseClick();
    const speed = flickSpeed(p.samples, e.timeStamp);
    if (e.type === 'pointerup' && shouldOpen(r.get(), speed, size.current.diag)) {
      velocity.current = speed * 1000;
      haptic('medium');
      useUi.getState().setFace(top);
    } else {
      settle();
    }
  };
  const onClick = (): void => {
    if (swallowClick.current || face !== shown) return;
    haptic('light');
    useUi.getState().setFace(top);
  };

  const Arrow = top === 'map' ? ArrowDownRight : ArrowUpLeft;
  const layer = (name: Face, child: ReactNode) => (
    <div
      ref={(el) => {
        layers.current[name] = el;
      }}
      className="cr-layer"
      data-face={name}
      data-place={name === top ? 'slice' : 'full'}
      // The face inside the circle is a picture until it is opened.
      inert={name === top}
    >
      {child}
    </div>
  );

  return (
    <div ref={root} className="cr" data-moving={moving || undefined}>
      {layer('camera', camera)}
      {layer('map', map)}
      <svg className="cr-rim" aria-hidden="true">
        <circle ref={shade} fill="none" stroke="var(--bg)" strokeOpacity="0.45" strokeWidth="5" />
        <circle ref={rim} fill="none" stroke="var(--text)" strokeOpacity="0.92" strokeWidth="2" />
      </svg>
      <button
        type="button"
        className="cr-handle"
        data-corner={top === 'map' ? 'tl' : 'br'}
        aria-label={top === 'map' ? 'Deschide harta' : 'Înapoi la cameră'}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={onClick}
      >
        <Arrow size={21} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}
