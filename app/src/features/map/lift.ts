/**
 * Markers have no altitude in maplibre, so pins that should float above a 3D
 * stage or gate get a screen-space offset instead: height in metres × pixels
 * per metre at this zoom × sin(pitch). Recomputed for all lifted markers at
 * once, and only when zoom or pitch moved enough to be visible.
 */
import type * as maplibregl from 'maplibre-gl';

interface Entry {
  base: [number, number];
  lift: number;
}

export interface LiftRegistry {
  add(marker: maplibregl.Marker, base: [number, number], lift: number): () => void;
}

/** Pixels per metre on the ground at the map centre (512 px tiles). */
export function pixelsPerMetre(zoom: number, lat: number): number {
  return (512 * 2 ** zoom) / (40_075_016.686 * Math.cos((lat * Math.PI) / 180));
}

/** Upward screen offset in px for something `liftM` metres tall. */
export function liftPx(liftM: number, zoom: number, pitchDeg: number, lat: number): number {
  return liftM * pixelsPerMetre(zoom, lat) * Math.sin((pitchDeg * Math.PI) / 180);
}

const registries = new WeakMap<maplibregl.Map, LiftRegistry>();

export function liftRegistry(map: maplibregl.Map): LiftRegistry {
  const existing = registries.get(map);
  if (existing) return existing;

  const entries = new Map<maplibregl.Marker, Entry>();
  let lastZoom = NaN;
  let lastPitch = NaN;

  const apply = (marker: maplibregl.Marker, e: Entry): void => {
    const dy = e.lift > 0 ? liftPx(e.lift, map.getZoom(), map.getPitch(), map.getCenter().lat) : 0;
    marker.setOffset([e.base[0], e.base[1] - dy]);
  };

  const onMove = (): void => {
    const z = map.getZoom();
    const p = map.getPitch();
    if (Math.abs(z - lastZoom) < 0.015 && Math.abs(p - lastPitch) < 0.4) return;
    lastZoom = z;
    lastPitch = p;
    for (const [marker, e] of entries) if (e.lift > 0) apply(marker, e);
  };
  map.on('move', onMove);

  const registry: LiftRegistry = {
    add(marker, base, lift) {
      const e = { base, lift };
      entries.set(marker, e);
      apply(marker, e);
      return () => {
        entries.delete(marker);
      };
    },
  };
  registries.set(map, registry);
  return registry;
}
