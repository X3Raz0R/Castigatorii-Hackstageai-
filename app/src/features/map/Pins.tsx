/**
 * Everything flat that stands on the 3D map: friends, photo stacks, labels, me.
 * React renders each pin once; every map frame then places them straight from
 * the 3D camera and hides the less important of any two that would touch.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CORNER_PX } from '@/shell/cornerMath';
import { mapReveal } from '@/state/map';
import type { MapEngine } from './engine';
import type { XY } from './scene/geometry';

export interface Pin {
  id: string;
  /** Higher wins the space. */
  priority: number;
  /** Ground position, or the position at a time in ms. */
  at: XY | ((now: number) => XY);
  /** Metres above the ground. */
  z?: number;
  /** Space it needs, CSS pixels. */
  size: [number, number];
  /** From `from` zoom steps on it wants this much instead (`data-wide` on the element); falls back to `size` where there is no room. */
  wide?: { from: number; size: [number, number] };
  /** `bottom`: stands on its point. `center`: lies on it. */
  anchor: 'bottom' | 'center';
  /** Zoom steps past the opening view from which it shows / up to which it shows. */
  from?: number;
  until?: number;
  /** Slides along the screen edge instead of leaving it. */
  keep?: boolean;
  label: string;
  onTap?: () => void;
  node: ReactNode;
}

/** A pin that is already showing may be touched this much before it gives way, so nothing flickers. */
const GRACE = 8;
const EDGE = 8;
/** Glide for positions that arrive every few seconds. */
const FOLLOW = 0.09;

export function Pins({ engine, pins, homeZoom }: { engine: MapEngine; pins: readonly Pin[]; homeZoom: number }) {
  const { map, world } = engine;
  const els = useRef(new Map<string, HTMLElement>());
  const shownAt = useRef(new Map<string, XY>());
  const live = useRef<readonly Pin[]>(pins);
  useLayoutEffect(() => {
    live.current = [...pins].sort((a, b) => b.priority - a.priority);
    map.triggerRepaint(); // with reduced motion nothing else would
  }, [map, pins]);

  useEffect(() => {
    const place = (): void => {
      if (mapReveal.progress < 0.5) return;
      const now = Date.now();
      const zoom = map.getZoom() - homeZoom;
      const { clientWidth: w, clientHeight: h } = map.getCanvas();
      const taken: [number, number, number, number][] = [];
      for (const pin of live.current) {
        const el = els.current.get(pin.id);
        if (!el) continue;
        const showing = el.dataset.off === undefined;
        const inRange = zoom >= (pin.from ?? -9) && zoom < (pin.until ?? 9);
        if (!inRange && !showing) continue;
        const target = typeof pin.at === 'function' ? pin.at(now) : pin.at;
        const was = shownAt.current.get(pin.id);
        const gap = was ? Math.hypot(target[0] - was[0], target[1] - was[1]) : 0;
        const xy: XY = was && gap > 0.3 && gap < 120 ? [was[0] + (target[0] - was[0]) * FOLLOW, was[1] + (target[1] - was[1]) * FOLLOW] : target;
        shownAt.current.set(pin.id, xy);
        const p = world.project(xy[0], xy[1], pin.z ?? 0);
        const g = showing ? GRACE : 0;
        let [left, top, off] = [0, 0, true];
        let wide = false;
        if (inRange) {
          for (const size of pin.wide && zoom >= pin.wide.from ? [pin.wide.size, pin.size] : [pin.size]) {
            const [pw, ph] = size;
            left = p.x - pw / 2;
            top = pin.anchor === 'bottom' ? p.y - ph : p.y - ph / 2;
            if (pin.keep) {
              left = Math.max(EDGE, Math.min(w - pw - EDGE, left));
              top = Math.max(EDGE * 5, Math.min(h - ph - CORNER_PX, top));
            }
            off =
              // More than half outside is not worth showing.
              left + pw / 2 < 0 ||
              left + pw / 2 > w ||
              top + ph / 2 < 0 ||
              top + ph / 2 > h ||
              Math.hypot(w - (left + pw / 2), h - (top + ph / 2)) < CORNER_PX + pw * 0.3 ||
              taken.some(([l, t, r, b]) => left + g < r && left + pw - g > l && top + g < b && top + ph - g > t);
            if (off) continue;
            taken.push([left, top, left + pw, top + ph]);
            wide = size !== pin.size;
            break;
          }
        }
        if (pin.wide && !off && wide !== (el.dataset.wide !== undefined)) {
          if (wide) el.dataset.wide = '';
          else delete el.dataset.wide;
          const [pw, ph] = wide ? pin.wide.size : pin.size;
          el.style.width = `${pw}px`;
          el.style.height = `${ph}px`;
        }
        if (off === showing) {
          if (off) el.dataset.off = '';
          else delete el.dataset.off;
        }
        if (!off) el.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      }
    };
    map.on('render', place);
    return () => {
      map.off('render', place);
    };
  }, [map, world, homeZoom]);

  // maplibre tells taps from pans for us; a pin under the finger takes the tap.
  useEffect(() => {
    const onClick = (e: { originalEvent: MouseEvent }): void => {
      if (e.originalEvent.detail === 0) return; // keyboard, handled on the button
      const id = (e.originalEvent.target as Element | null)?.closest?.<HTMLElement>('[data-pin]')?.dataset.pin;
      if (id) live.current.find((p) => p.id === id)?.onTap?.();
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);

  return createPortal(
    <div className="mp-pins" data-chrome="">
      {pins.map((pin) => {
        const Tag = pin.onTap ? 'button' : 'div';
        return (
          <Tag
            key={pin.id}
            ref={(el: HTMLElement | null) => {
              if (el) els.current.set(pin.id, el);
              else {
                els.current.delete(pin.id);
                shownAt.current.delete(pin.id);
              }
            }}
            className="mp-pin"
            data-pin={pin.id}
            // Hidden until the first frame has placed it; from then on only that loop changes this.
            data-off=""
            aria-label={pin.label}
            style={{ width: pin.size[0], height: pin.size[1], zIndex: pin.priority }}
            // maplibre drops clicks made from a keyboard: they have no position.
            onClick={pin.onTap && ((e: { detail: number }) => void (e.detail === 0 && pin.onTap?.()))}
            {...(pin.onTap ? { type: 'button' as const } : { role: 'img' })}
          >
            {pin.node}
          </Tag>
        );
      })}
    </div>,
    map.getCanvasContainer(),
  );
}
