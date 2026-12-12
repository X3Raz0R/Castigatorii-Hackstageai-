import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { cx } from '@/ui';
import { cityPainter, festivalPainter, patternPainter } from './farSidePaint';
import type { Painter } from './farSidePaint';
import { generateFestival, generateLightPattern, generateSkyline, hueOf, seedFrom } from './skyline';
import './portal.css';

export type FarSideVariant = 'city' | 'festival' | 'pattern';

export interface FarSideVisualProps {
  /** Seeds the scene: the same name always draws the same place. */
  name: string;
  /** Gate colour (hex). Tints the glow, the accent windows and the lights. */
  color: string;
  /**
   * `city`: parallax night skyline of the far city. `festival`: this side of
   * the gate. `pattern`: abstract light pattern for sponsor gates and the Portal.
   */
  variant?: FarSideVariant;
  /** Freeze on the current frame (covered by another overlay, off-screen tab…). */
  paused?: boolean;
  /** Announce it as an image; decorative (hidden from assistive tech) without one. */
  label?: string;
  className?: string;
}

/** Longest canvas side in device pixels: plenty inside a ring, small enough to stay cheap. */
const MAX_PX = 512;
const FRAME_MS = 1000 / 30;
/** A resize animation fires every frame; rebuild the offscreen layers once it settles. */
const RESIZE_SETTLE_MS = 140;

function painterFor(variant: FarSideVariant, name: string, color: string, W: number, H: number): Painter {
  const hue = hueOf(color);
  if (variant === 'festival') return festivalPainter(generateFestival(name), hue, W, H);
  if (variant === 'pattern') return patternPainter(generateLightPattern(name), hue, W, H);
  return cityPainter(generateSkyline(name), hue, W, H);
}

/**
 * Generated stand-in for footage that does not exist: always shows something,
 * costs no bytes. Fills its parent and inherits its border radius. Draws at
 * most 30 fps and stops completely while hidden, paused or off-screen; with
 * reduced motion it is a still image.
 */
export function FarSideVisual({ name, color, variant = 'city', paused = false, label, className }: FarSideVisualProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion() === true;
  const pausedRef = useRef(paused);
  const wake = useRef<(() => void) | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!wrap || !canvas || !ctx) return;

    let painter: Painter | null = null;
    let disposed = false;
    let raf = 0;
    let last = 0;
    // Start each scene at its own moment so two gates never move in lockstep.
    let clock = 3 + (seedFrom(name) % 600) / 10;
    let onScreen = true;
    let settle: ReturnType<typeof setTimeout> | undefined;

    const build = () => {
      const cssW = wrap.clientWidth;
      const cssH = wrap.clientHeight;
      if (cssW < 2 || cssH < 2) return;
      const scale = Math.min(Math.min(window.devicePixelRatio || 1, 2), MAX_PX / Math.max(cssW, cssH));
      const W = Math.max(48, Math.round(cssW * scale));
      const H = Math.max(48, Math.round(cssH * scale));
      if (painter && canvas.width === W && canvas.height === H) return;
      canvas.width = W;
      canvas.height = H;
      painter = painterFor(variant, name, color, W, H);
      painter.draw(ctx, clock);
    };

    const running = () => onScreen && !document.hidden && !pausedRef.current && !reduced;

    const frame = (now: number) => {
      raf = 0;
      if (disposed || !running()) return;
      raf = requestAnimationFrame(frame);
      // -1 ms of slack: a 60 Hz display delivers frames a hair early or late.
      if (last && now - last < FRAME_MS - 1) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      clock += dt;
      painter?.draw(ctx, clock);
    };

    const kick = () => {
      if (disposed || raf || !running()) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    wake.current = kick;

    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) {
        first = false;
        build();
        kick();
        return;
      }
      clearTimeout(settle);
      settle = setTimeout(build, RESIZE_SETTLE_MS);
    });
    ro.observe(wrap);

    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
            kick();
          });
    io?.observe(wrap);

    document.addEventListener('visibilitychange', kick);

    return () => {
      disposed = true;
      wake.current = null;
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(settle);
      ro.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', kick);
    };
  }, [name, color, variant, reduced]);

  useEffect(() => {
    pausedRef.current = paused;
    wake.current?.();
  }, [paused]);

  return (
    <div
      ref={wrapRef}
      className={cx('pt-far', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <canvas ref={canvasRef} className="pt-far__canvas" />
    </div>
  );
}
