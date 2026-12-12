/**
 * Owns the maplibre map and its 3D world: the camera views (corner slice, full
 * screen), and the one clock that decides when a frame is worth drawing.
 */
import * as maplibregl from 'maplibre-gl';
// maplibre 6 looks for its worker next to its own module file, which does not
// exist once Vite has bundled it. Ship the worker as our own chunk instead.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { LngLat } from '@shared/contracts';
import { NIBIRU, OPENING, stageById } from '@/data';
import { mapReveal } from '@/state/map';
import { useUi } from '@/state/ui';
import type { Overlay } from '@/state/ui';
import { drawnAt } from './scene/layout';
import { nibiruStyle } from './scene/style';
import { worldLayer } from './scene/world/layer';
import type { WorldLayer } from './scene/world/layer';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

/** Overlays that leave part of the map visible; everything else hides it completely. */
const SHEETS = new Set<Overlay['kind']>(['zone', 'place', 'friend', 'target', 'newGroup', 'invite', 'settings']);

const FPS = { slice: 10, moving: 30, idle: 30, underSheet: 15 } as const;
const MAX_PIXEL_RATIO = 1.75;
/** A phone that cannot hold the frame rate gets this instead, once. */
const LOW_PIXEL_RATIO = 1.2;
const SLOW_FRAME_MS = 40;
/**
 * Distance from the eye to the ground it looks at, in CSS px. A long lens, as in the
 * drawing: what stands far away stays big. maplibre's default also grows with the screen
 * height and bends the picture; fixed, the corner view is the same on every phone and one
 * still (map-still.webp) fits all.
 */
const EYE_PX = 2200;
/** Once the live map has faded in over the still (map.css), the view opens up if the map is already on screen. */
const INTRO_MS = 1100;

export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

interface View {
  lng: number;
  lat: number;
  zoom: number;
  pitch: number;
  bearing: number;
  padding: { top: number; right: number; bottom: number; left: number };
}

const NO_PADDING = { top: 0, right: 0, bottom: 0, left: 0 };

/** The opening view, scaled so every phone sees the same width of festival. */
export function homeView(width: number): View {
  const [lng, lat] = OPENING;
  return {
    lng,
    lat,
    zoom: NIBIRU.zoom + Math.log2(Math.max(320, width) / 375),
    pitch: NIBIRU.pitch,
    bearing: NIBIRU.bearing,
    padding: NO_PADDING,
  };
}

/**
 * What the corner circle looks at: the main stage, centred inside the quarter.
 * map-still.webp is a picture of this view, 448×998 CSS px from the top left corner:
 * export it again when this view or the scene changes.
 */
function sliceView(width: number, height: number): View {
  const [lng, lat] = stageById('main')?.position ?? OPENING;
  return {
    ...homeView(width),
    lng,
    lat,
    // Close to the opening view, so a still held full-screen is already a good map.
    zoom: NIBIRU.zoom - 0.12,
    padding: { top: 0, left: 0, right: width - 2 * 56, bottom: height - 2 * 62 },
  };
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

function mixViews(a: View, b: View, t: number): View {
  const turn = ((((b.bearing - a.bearing) % 360) + 540) % 360) - 180;
  return {
    lng: mix(a.lng, b.lng, t),
    lat: mix(a.lat, b.lat, t),
    zoom: mix(a.zoom, b.zoom, t),
    pitch: mix(a.pitch, b.pitch, t),
    bearing: a.bearing + turn * t,
    padding: {
      top: mix(a.padding.top, b.padding.top, t),
      right: mix(a.padding.right, b.padding.right, t),
      bottom: mix(a.padding.bottom, b.padding.bottom, t),
      left: mix(a.padding.left, b.padding.left, t),
    },
  };
}

export interface MapEngine {
  map: maplibregl.Map;
  world: WorldLayer;
  /** Flies back to the opening view. */
  recentre(): void;
  /** The user has wandered off the opening view. */
  isAway(): boolean;
  /** Brings a place into the part of the screen a bottom sheet leaves free. */
  focus(at: LngLat): void;
  /** Shows a whole walk at once. */
  frame(path: LngLat[]): void;
  /** Forgets a focus or frame that is still waiting for the view to finish opening. */
  forget(): void;
  destroy(): void;
}

export interface EngineEvents {
  onReady(): void;
  onFail(): void;
  /** The GPU context is gone. The 3D layer cannot come back by itself: start a new engine. */
  onLost(): void;
}

export function startEngine(container: HTMLElement, { onReady, onFail, onLost }: EngineEvents): MapEngine | null {
  const size = (): [number, number] => [container.clientWidth || 375, container.clientHeight || 812];
  let full = homeView(size()[0]);
  const world = worldLayer();
  let map: maplibregl.Map;
  try {
    map = new maplibregl.Map({
      container,
      style: nibiruStyle(),
      center: [full.lng, full.lat],
      zoom: full.zoom,
      pitch: full.pitch,
      bearing: full.bearing,
      minZoom: 15.7,
      maxZoom: 20.4,
      maxPitch: 62,
      attributionControl: false,
      maplibreLogo: false,
      renderWorldCopies: false,
      fadeDuration: 0,
      pixelRatio: Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO),
      canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' },
      validateStyle: import.meta.env.DEV,
      clickTolerance: 6,
    });
  } catch (err) {
    console.error('[nibi] map failed to start', err);
    onFail();
    return null;
  }

  const lens = (): void => {
    map.setVerticalFieldOfView((2 * Math.atan(size()[1] / 2 / EYE_PX) * 180) / Math.PI);
  };
  const apply = (v: View): void => {
    map.jumpTo({ center: [v.lng, v.lat], zoom: v.zoom, pitch: v.pitch, bearing: v.bearing, padding: v.padding });
  };
  const current = (): View => {
    const c = map.getCenter();
    return { lng: c.lng, lat: c.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), padding: NO_PADDING };
  };

  /** A finger on the map must not move a camera the reveal is driving. Pins keep their taps. */
  const gestures = (on: boolean): void => {
    map.getCanvasContainer().style.pointerEvents = on ? '' : 'none';
  };
  /** Where the camera is in the slice → full blend; −1 = the user is driving. */
  let blended = -1;
  /** False until the first frame: before it there is no user view to remember. */
  let looked = false;
  /** When the live map had replaced the still; until then the view stays exactly where the still is. */
  let liveAt = Infinity;
  /** A camera move asked for while the view was still opening. */
  let next: (() => void) | null = null;
  const frameReveal = (): void => {
    const { settled } = mapReveal;
    const intro = liveAt === Infinity ? 0 : reducedMotion() ? 1 : (performance.now() - liveAt) / INTRO_MS;
    const progress = Math.min(mapReveal.progress, Math.max(0, intro));
    world.setWindow(mapReveal.progress === 0 ? 118 : null);
    if (progress >= 1 && settled) {
      if (blended === -1) return;
      blended = -1;
      gestures(true);
      apply(full); // also when already there: its moveend tells the controls where we are
      next?.();
      next = null;
      return;
    }
    if (blended === -1) {
      // Leaving the map: remember what the user was looking at.
      map.stop();
      if (looked) full = current();
      looked = true;
      gestures(false);
    }
    if (progress === blended) return;
    blended = progress;
    const [w, h] = size();
    // The view settles well before the circle has finished opening.
    const t = Math.min(1, progress / 0.8);
    apply(mixViews(sliceView(w, h), full, t * t * (3 - 2 * t)));
  };

  // ── the clock ──
  let raf = 0;
  /** After destroy or a lost GPU context no late callback may touch the map or announce it. */
  let dead = false;
  let last = 0;
  let before = 0;
  let pace = 16;
  let lowered = false;
  const overlays = (): { hidden: boolean; sheet: boolean } => {
    const list = useUi.getState().overlays;
    return { hidden: list.some((o) => !SHEETS.has(o.kind)), sheet: list.length > 0 };
  };
  const loop = (now: number): void => {
    raf = requestAnimationFrame(loop);
    const { hidden, sheet } = overlays();
    const gap = now - before;
    before = now;
    if (hidden || document.hidden) return;
    // Single long gaps are the app doing something else; a steady slow pace is the GPU.
    if (mapReveal.progress >= 1 && gap < 250) pace += (gap - pace) * 0.03;
    if (!lowered && pace > SLOW_FRAME_MS) {
      lowered = true;
      map.setPixelRatio(Math.min(map.getPixelRatio(), LOW_PIXEL_RATIO));
    }
    const { progress, settled } = mapReveal;
    const atRest = settled && (progress === 0 || progress >= 1);
    const fps = !atRest ? FPS.moving : progress === 0 ? FPS.slice : sheet ? FPS.underSheet : FPS.idle;
    // 4 ms of slack: rAF never lands exactly on the interval.
    if (now - last < 1000 / fps - 4) return;
    if (atRest && blended === (progress === 0 ? 0 : -1) && reducedMotion() && last > 0) return;
    last = now;
    frameReveal();
    map.triggerRepaint();
  };

  lens();
  frameReveal(); // before the first tiles are asked for
  let fallback: ReturnType<typeof setTimeout> | undefined;
  const shown = (): void => {
    clearTimeout(fallback);
    container.removeEventListener('transitionend', faded);
    if (liveAt === Infinity) liveAt = performance.now();
  };
  const faded = (ev: TransitionEvent): void => {
    if (ev.target === container) shown();
  };
  // Building the world blocks for a moment: not while the circle is travelling.
  let offSettle: (() => void) | null = null;
  const whenSettled = (go: () => void): void => {
    if (mapReveal.settled) go();
    else
      offSettle = mapReveal.subscribe((_, settled) => {
        if (!settled) return;
        offSettle?.();
        offSettle = null;
        go();
      });
  };
  map.on('load', () => whenSettled(() => {
    if (dead) return;
    map.addLayer(world);
    const first = (): void => {
      if (!map.areTilesLoaded()) return;
      map.off('render', first);
      requestAnimationFrame(() => {
        if (!dead) onReady();
      });
      // With reduced motion the still fades straight into the full view.
      if (reducedMotion()) liveAt = 0;
      else {
        container.addEventListener('transitionend', faded);
        fallback = setTimeout(shown, 900);
      }
    };
    map.on('render', first);
    raf = requestAnimationFrame(loop);
  }));
  map.on('error', (e) => console.warn('[nibi] map error', e.error?.message ?? e));

  // Keep the festival on screen without maplibre's hard bounds, which fight the slice's padding.
  map.on('moveend', () => {
    if (blended !== -1) return;
    const [w, s, e, n] = NIBIRU.bounds;
    const c = map.getCenter();
    const lng = Math.max(w, Math.min(e, c.lng));
    const lat = Math.max(s, Math.min(n, c.lat));
    if (Math.abs(lng - c.lng) + Math.abs(lat - c.lat) > 1e-6) map.easeTo({ center: [lng, lat], duration: 300 });
  });

  const canvas = map.getCanvas();
  const lost = (ev: Event): void => {
    ev.preventDefault();
    dead = true;
    cancelAnimationFrame(raf);
    onLost();
  };
  canvas.addEventListener('webglcontextlost', lost);
  const onResize = (): void => {
    lens();
    if (blended >= 0) blended = -2; // frame again with the new size
  };
  map.on('resize', onResize);

  const travel = (): number => (reducedMotion() ? 0 : 900);
  /** While the reveal drives the camera, the last move asked for waits for its turn. */
  const whenFree = (move: () => void): void => {
    if (blended === -1) move();
    else next = move;
  };

  const engine: MapEngine = {
    map,
    world,
    recentre() {
      const v = homeView(size()[0]);
      map.flyTo({ center: [v.lng, v.lat], zoom: v.zoom, pitch: v.pitch, bearing: v.bearing, duration: travel(), essential: true });
    },
    isAway() {
      if (blended !== -1) return false;
      const [w, h] = size();
      const v = homeView(w);
      const c = map.project([v.lng, v.lat]);
      const turned = Math.abs(((map.getBearing() - v.bearing + 540) % 360) - 180);
      return Math.abs(map.getZoom() - v.zoom) > 0.25 || Math.hypot(c.x - w / 2, c.y - h / 2) > 90 || turned > 20;
    },
    focus(at) {
      const [w, h] = size();
      whenFree(() => map.easeTo({ center: drawnAt(at), zoom: Math.max(map.getZoom(), homeView(w).zoom + 0.7), offset: [0, -h * 0.2], duration: travel(), essential: true }));
    },
    frame(walk) {
      if (walk.length === 0) return;
      const path = walk.map(drawnAt);
      const box = new maplibregl.LngLatBounds(path[0], path[0]);
      for (const p of path) box.extend(p);
      const v = homeView(size()[0]);
      whenFree(() => {
        // Already all in sight: the opening view is the best picture of it.
        const [w, h] = size();
        const seen = path.map((p) => map.project(p));
        if (!engine.isAway() && seen.every((p) => p.x > 20 && p.x < w - 20 && p.y > 60 && p.y < h - 16)) return;
        const fit = map.cameraForBounds(box, { bearing: v.bearing, pitch: v.pitch, padding: { top: 100, right: 40, bottom: 130, left: 40 }, maxZoom: v.zoom + 0.6 });
        // The box is loose around a diagonal walk: never end up further away than the opening view.
        if (fit) map.easeTo({ ...fit, zoom: Math.max(fit.zoom ?? v.zoom, v.zoom), pitch: v.pitch, duration: travel(), essential: true });
      });
    },
    forget() {
      next = null;
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      clearTimeout(fallback);
      container.removeEventListener('transitionend', faded);
      offSettle?.();
      canvas.removeEventListener('webglcontextlost', lost);
      // map.remove() forgets custom layers without telling them.
      if (map.getLayer(world.id)) map.removeLayer(world.id);
      map.remove();
    },
  };
  if (import.meta.env.DEV) (window as unknown as { __nibiMap?: MapEngine }).__nibiMap = engine;
  return engine;
}
