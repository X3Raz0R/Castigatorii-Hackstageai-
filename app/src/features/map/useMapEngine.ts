/**
 * Owns the maplibre instance: creates it, swaps the style when the venue (or
 * the hackstage anchor, or tile availability) changes, moves the camera to the
 * new venue, and reports readiness and street-tile failures.
 */
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
// maplibre 6 looks for its worker next to its own module file, which does not
// exist once Vite has bundled it. Ship the worker as our own chunk instead.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { Venue } from '@shared/contracts';
import { HACKSTAGE_ID, NIBIRU_ID, getHackstageAnchor, venueById } from '@/data';
import { useLink } from '@/state/link';
import { STREET_SOURCE, hackstageStyle, nibiruStyle } from './scene/style';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

export interface MapEngine {
  map: maplibregl.Map | null;
  /** First style finished loading. */
  ready: boolean;
  /** WebGL could not start (or the context was lost for good). */
  failed: boolean;
  /** Bumped on every `style.load`; overlay data must be re-applied after it. */
  epoch: number;
  /** Venue whose style is currently loaded. */
  styleVenue: string | null;
  /** Street tiles failed; hackstage shows the plain demo floor. */
  tilesOffline: boolean;
}

function styleFor(venueId: string, streets: boolean): StyleSpecification {
  if (venueId === HACKSTAGE_ID) return hackstageStyle(getHackstageAnchor(), streets);
  const nibiru = venueById(NIBIRU_ID)!;
  return nibiruStyle(nibiru.center);
}

function zoomRange(venue: Venue): { min: number; max: number } {
  return venue.mapKind === 'stylized' ? { min: 14.6, max: 19.6 } : { min: 15, max: 20.5 };
}

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Lands on a venue with a short settle instead of a cut. */
function showVenue(map: maplibregl.Map, venue: Venue, animate: boolean): void {
  const range = zoomRange(venue);
  map.setMaxBounds(null);
  map.setMinZoom(range.min);
  map.setMaxZoom(range.max);
  if (!animate || reducedMotion()) {
    map.jumpTo({ center: venue.center, zoom: venue.zoom, pitch: venue.pitch, bearing: venue.bearing });
  } else {
    map.jumpTo({
      center: venue.center,
      zoom: Math.max(range.min, venue.zoom - 0.9),
      pitch: Math.max(0, venue.pitch - 18),
      bearing: venue.bearing + 28,
    });
    map.easeTo({
      zoom: venue.zoom,
      pitch: venue.pitch,
      bearing: venue.bearing,
      duration: 1500,
      easing: (k) => 1 - (1 - k) ** 3,
      essential: true,
    });
  }
  map.setMaxBounds(venue.bounds);
}

export function useMapEngine(
  container: RefObject<HTMLDivElement | null>,
  venueId: string,
  revision: number,
  attempt: number,
): MapEngine {
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [styleVenue, setStyleVenue] = useState<string | null>(null);
  const [streets, setStreets] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const applied = useRef<{ venueId: string; revision: number; streets: boolean } | null>(null);

  // Create the map (again after "try again").
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const venue = venueById(venueId) ?? venueById(NIBIRU_ID)!;
    const range = zoomRange(venue);
    let instance: maplibregl.Map;
    setFailed(false);
    setReady(false);
    try {
      instance = new maplibregl.Map({
        container: el,
        style: styleFor(venue.id, streets),
        center: venue.center,
        zoom: venue.zoom,
        pitch: venue.pitch,
        bearing: venue.bearing,
        minZoom: range.min,
        maxZoom: range.max,
        maxPitch: 72,
        maxBounds: venue.bounds,
        attributionControl: false,
        maplibreLogo: false,
        renderWorldCopies: false,
        fadeDuration: 0,
        // Crisp extrusion edges, but never render more than 2× pixels on dense phones.
        pixelRatio: Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2),
        canvasContextAttributes: { antialias: true, powerPreference: 'high-performance' },
        validateStyle: import.meta.env.DEV,
        clickTolerance: 4,
      });
    } catch (err) {
      console.error('[nibi] map failed to start', err);
      setFailed(true);
      return;
    }
    applied.current = { venueId: venue.id, revision, streets };
    // OSM credit for the street tiles; bottom-left, above the crew strip.
    instance.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    let tileLoaded = false;
    let tileErrors = 0;
    instance.on('load', () => setReady(true));
    instance.on('style.load', () => {
      setEpoch((e) => e + 1);
      setStyleVenue(applied.current?.venueId ?? null);
      tileLoaded = false;
      tileErrors = 0;
    });
    instance.on('sourcedata', (e) => {
      if (e.sourceId === STREET_SOURCE && e.tile) tileLoaded = true;
    });
    instance.on('error', (e) => {
      const sourceId = (e as unknown as { sourceId?: string }).sourceId;
      if (sourceId !== STREET_SOURCE) {
        console.warn('[nibi] map error', e.error?.message ?? e);
        return;
      }
      tileErrors += 1;
      // The TileJSON itself failing, or a run of tile errors, means no street map today.
      if (!tileLoaded || tileErrors >= 6) setStreets(false);
    });
    const canvas = instance.getCanvas();
    const lost = (ev: Event): void => {
      ev.preventDefault();
      setFailed(true);
    };
    canvas.addEventListener('webglcontextlost', lost);
    setMap(instance);

    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      instance.remove();
      setMap(null);
      setReady(false);
      setStyleVenue(null);
    };
    // Recreated only on retry; venue changes go through setStyle below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // Try the street tiles again whenever the link comes back.
  useEffect(() => {
    let previous = useLink.getState().status;
    return useLink.subscribe((s) => {
      if (s.status === 'online' && previous !== 'online') setStreets(true);
      previous = s.status;
    });
  }, []);

  // Venue, anchor or tile availability changed: new style, maybe a new camera.
  useEffect(() => {
    if (!map) return;
    const last = applied.current;
    if (last && last.venueId === venueId && last.revision === revision && last.streets === streets) return;
    const venue = venueById(venueId);
    if (!venue) return;
    // The anchor only moves hackstage geometry; Nibiru's style does not need a rebuild.
    if (last && venueId !== HACKSTAGE_ID && last.venueId === venueId) {
      applied.current = { venueId, revision, streets };
      return;
    }
    const venueChanged = !last || last.venueId !== venueId;
    const anchorMoved = venueId === HACKSTAGE_ID && last !== null && last.revision !== revision;
    applied.current = { venueId, revision, streets };
    map.setStyle(styleFor(venueId, streets), { diff: false });
    if (venueChanged || anchorMoved) showVenue(map, venue, true);
  }, [map, venueId, revision, streets]);

  return {
    map,
    ready,
    failed,
    epoch,
    styleVenue,
    tilesOffline: venueId === HACKSTAGE_ID && !streets && getHackstageAnchor() !== null,
  };
}
