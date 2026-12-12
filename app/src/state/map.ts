/**
 * What the map shares with the sheets and the shell: the active walking route,
 * and how far the corner transition has uncovered the map.
 */
import { create } from 'zustand';

/** Anything on the map you can walk to. */
export interface MapTarget {
  kind: 'stage' | 'gate' | 'friend';
  id: string;
}

/** Measured by the map's route controller. */
export interface RouteInfo {
  label: string;
  minutes: number;
  metres: number;
  /** The route starts at the demo point because this phone is not at the festival. */
  simulated: boolean;
}

interface MapState {
  route: MapTarget | null;
  routeInfo: RouteInfo | null;
  /** Draws the walking route to `target` and frames it. */
  routeTo(target: MapTarget): void;
  clearRoute(): void;
  /** Map-internal. */
  setRouteInfo(info: RouteInfo | null): void;
}

export const useMap = create<MapState>()((set) => ({
  route: null,
  routeInfo: null,
  routeTo: (target) => set({ route: target, routeInfo: null }),
  clearRoute: () => set({ route: null, routeInfo: null }),
  setRouteInfo: (routeInfo) => set({ routeInfo }),
}));

type RevealListener = (progress: number, settled: boolean) => void;
const listeners = new Set<RevealListener>();

/**
 * Written by the shell on every frame of the corner transition, read by the map
 * to frame its camera and to decide how often to render. Not React state on
 * purpose. `progress` 0 = only the corner slice is visible, 1 = full screen.
 */
export const mapReveal = {
  progress: 0,
  settled: true,
  set(progress: number, settled: boolean): void {
    if (progress === mapReveal.progress && settled === mapReveal.settled) return;
    mapReveal.progress = progress;
    mapReveal.settled = settled;
    for (const fn of listeners) fn(progress, settled);
  },
  subscribe(fn: RevealListener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
