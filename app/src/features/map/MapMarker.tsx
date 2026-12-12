/**
 * A maplibre Marker hosting a React subtree through a portal.
 *
 * Cheap on purpose: the marker element is created once, position changes go
 * straight to `marker.setLngLat` (optionally tweened with rAF), and only the
 * portal's own subtree re-renders when its props change — never the map.
 * Taps and long presses are recognised here so map drags never count as taps.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import type { LngLat } from '@shared/contracts';
import { lerpLngLat } from '@/lib/geo';
import { liftRegistry } from './lift';

export const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 10;
const TWEEN_MS = 900;

export interface MapMarkerProps {
  map: maplibregl.Map;
  lngLat: LngLat;
  children: ReactNode;
  anchor?: maplibregl.PositionAnchor;
  /** Pixel offset before the lift is added. */
  offset?: [number, number];
  /** Float this many metres above the ground (stages, gates). */
  lift?: number;
  /** Glide to new positions instead of jumping (moving people). */
  animate?: boolean;
  /** Stacking order among markers. */
  z?: number;
  label?: string;
  rotation?: number;
  rotationAlignment?: maplibregl.Alignment;
  onTap?: () => void;
  onLongPress?: () => void;
  className?: string;
}

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function MapMarker({
  map,
  lngLat,
  children,
  anchor = 'center',
  offset = [0, 0],
  lift = 0,
  animate = false,
  z = 1,
  label,
  rotation,
  rotationAlignment,
  onTap,
  onLongPress,
  className,
}: MapMarkerProps) {
  const [el] = useState(() => {
    const div = document.createElement('div');
    div.className = 'mp-marker';
    return div;
  });
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const shown = useRef<LngLat>(lngLat);
  const tween = useRef(0);
  const handlers = useRef({ onTap, onLongPress });
  useLayoutEffect(() => {
    handlers.current = { onTap, onLongPress };
  });

  // Create once per map; the props below are applied by their own effects.
  useLayoutEffect(() => {
    const marker = new maplibregl.Marker({
      element: el,
      anchor,
      offset,
      subpixelPositioning: true,
      rotationAlignment: rotationAlignment ?? 'auto',
      pitchAlignment: 'viewport',
    })
      .setLngLat(shown.current)
      .addTo(map);
    markerRef.current = marker;
    return () => {
      cancelAnimationFrame(tween.current);
      marker.remove();
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- anchor/alignment are fixed per marker kind
  }, [map, el]);

  // Lift keeps the pin above the 3D object as zoom and pitch change.
  useLayoutEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;
    return liftRegistry(map).add(marker, offset, lift);
  }, [map, lift, offset[0], offset[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;
    const from = shown.current;
    const to = lngLat;
    if (from[0] === to[0] && from[1] === to[1]) return;
    cancelAnimationFrame(tween.current);
    if (!animate || reducedMotion()) {
      shown.current = to;
      marker.setLngLat(to);
      return;
    }
    const began = performance.now();
    const step = (now: number): void => {
      const k = Math.min(1, (now - began) / TWEEN_MS);
      const eased = 1 - (1 - k) ** 3;
      shown.current = lerpLngLat(from, to, eased);
      marker.setLngLat(shown.current);
      if (k < 1) tween.current = requestAnimationFrame(step);
    };
    tween.current = requestAnimationFrame(step);
  }, [lngLat[0], lngLat[1], animate]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (rotation !== undefined) markerRef.current?.setRotation(rotation);
  }, [rotation]);

  useEffect(() => {
    el.style.zIndex = String(z);
    // classList, not className: maplibre keeps its own positioning classes on this element.
    const extra = className ? className.split(/\s+/).filter(Boolean) : [];
    el.classList.add(...extra);
    if (label) {
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', label);
      el.tabIndex = 0;
    } else {
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
      el.removeAttribute('tabindex');
    }
    return () => {
      el.classList.remove(...extra);
    };
  }, [el, z, className, label]);

  // Tap / long-press recognition with native listeners (no React synthetic events through the portal).
  useEffect(() => {
    let start: { x: number; y: number; id: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let longFired = false;
    const clear = (): void => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const down = (e: PointerEvent): void => {
      if (e.button > 0) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
      longFired = false;
      clear();
      if (handlers.current.onLongPress) {
        timer = setTimeout(() => {
          timer = null;
          longFired = true;
          handlers.current.onLongPress?.();
        }, LONG_PRESS_MS);
      }
    };
    const move = (e: PointerEvent): void => {
      if (!start || e.pointerId !== start.id) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_TOLERANCE_PX) {
        start = null;
        clear();
      }
    };
    const up = (e: PointerEvent): void => {
      if (!start || e.pointerId !== start.id) return;
      start = null;
      clear();
      if (!longFired) handlers.current.onTap?.();
    };
    const cancel = (): void => {
      start = null;
      clear();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlers.current.onTap?.();
      }
    };
    // Stop the long-press context menu on Android WebView.
    const menu = (e: Event): void => e.preventDefault();
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('pointerleave', cancel);
    el.addEventListener('keydown', key);
    el.addEventListener('contextmenu', menu);
    return () => {
      clear();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('pointerleave', cancel);
      el.removeEventListener('keydown', key);
      el.removeEventListener('contextmenu', menu);
    };
  }, [el]);

  return createPortal(children, el);
}
