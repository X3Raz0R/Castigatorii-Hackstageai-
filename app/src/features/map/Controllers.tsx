/**
 * Behaviour that lives on the map but draws no React UI: tap-to-stop,
 * camera commands, my accuracy ring, and the route controller.
 */
import { useEffect, useMemo, useRef } from 'react';
import type * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import type { Feature, LineString } from 'geojson';
import type { LngLat, PoiRef } from '@shared/contracts';
import { entrancesOf, gateById, stageById, stageFront, useVenuesRevision, venueById } from '@/data';
import { formatDistance, haversine } from '@/lib/geo';
import { getLang, getStrings, useStrings } from '@/lib/i18n';
import { useFriends } from '@/state/friends';
import { mapCamera, useMap } from '@/state/map';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { haptic } from '@/ui';
import { pathBounds, planRoute } from './route';
import { EMPTY } from './scene/geometry';
import { DASH_FRAMES, ROUTE_DASH_LAYER, SRC } from './scene/style';
import { strings } from './strings';

/** How long the route dashes march before settling (they restart when the map is uncovered). */
const ROUTE_ANIM_MS = 10_000;

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function source(map: maplibregl.Map, id: string): GeoJSONSource | null {
  try {
    return (map.getSource(id) as GeoJSONSource | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Pixels the floating chrome covers, so framed content stays visible. */
function chromePadding(map: maplibregl.Map): maplibregl.PaddingOptions {
  const h = map.getContainer().clientHeight;
  return { top: Math.min(220, h * 0.28), bottom: Math.min(230, h * 0.3), left: 48, right: 64 };
}

// ───────────────────────────── targets ───────────────────────────────

interface ResolvedTarget {
  position: LngLat;
  label: string;
  color: string;
}

const PIN_COLOR = '#FF5A2A';

/** Where a route or a camera should go for this ref, in the venue on screen. */
function resolveTarget(ref: PoiRef, venueId: string, forRoute: boolean): ResolvedTarget | null {
  switch (ref.kind) {
    case 'stage': {
      const stage = stageById(ref.id);
      if (!stage) return null;
      return { position: (forRoute ? stageFront(ref.id) : null) ?? stage.position, label: stage.name, color: stage.color };
    }
    case 'gate': {
      const gate = gateById(ref.id, venueId);
      return gate ? { position: gate.position, label: gate.name, color: gate.color } : null;
    }
    case 'friend': {
      const state = useFriends.getState();
      const fix = state.fixes[ref.id];
      const profile = state.byId(ref.id)?.profile;
      if (!fix) return null;
      return {
        position: [fix.lng, fix.lat],
        label: profile?.name ?? ref.id,
        color: profile ? `hsl(${Math.round(profile.hue) % 360} 88% 62%)` : PIN_COLOR,
      };
    }
    case 'pin':
      return { position: [ref.lng, ref.lat], label: ref.label, color: PIN_COLOR };
  }
}

// ───────────────────────────── hooks ─────────────────────────────────

/** Tapping the map itself (not a marker) stops the snippet and clears the selection. */
function useMapTap(map: maplibregl.Map): void {
  useEffect(() => {
    const onClick = (e: maplibregl.MapMouseEvent): void => {
      const target = e.originalEvent?.target;
      if (target instanceof Element && target.closest('.mp-marker, .maplibregl-ctrl')) return;
      if (usePlayer.getState().stageId) usePlayer.getState().stop();
      useMap.getState().select(null);
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);
}

function useCameraCommands(map: maplibregl.Map, venueId: string): void {
  useEffect(
    () =>
      mapCamera.subscribe((cmd) => {
        const venue = venueById(venueId);
        const duration = reducedMotion() ? 0 : 1200;
        const t = getStrings(strings);
        switch (cmd.type) {
          case 'focus': {
            const target = resolveTarget(cmd.ref, venueId, false);
            if (!target) {
              if (cmd.ref.kind === 'friend') useUi.getState().toast(t.targetUnknown, 'warn');
              return;
            }
            map.flyTo({
              center: target.position,
              zoom: Math.max(map.getZoom(), (venue?.zoom ?? 16) + 1.5),
              pitch: 58,
              duration,
              essential: true,
            });
            return;
          }
          case 'me': {
            const fix = useFriends.getState().myFix;
            if (!fix) {
              useUi.getState().toast(t.noGpsYet, 'info');
              return;
            }
            const me: LngLat = [fix.lng, fix.lat];
            if (venue) {
              const [w, s, e, n] = venue.bounds;
              const inside = me[0] >= w && me[0] <= e && me[1] >= s && me[1] <= n;
              if (!inside) {
                useUi.getState().toast(t.away(formatDistance(haversine(me, venue.center), getLang())), 'info');
                return;
              }
            }
            map.flyTo({ center: me, zoom: Math.max(map.getZoom(), (venue?.zoom ?? 16) + 1.6), duration, essential: true });
            return;
          }
          case 'north':
            map.easeTo({ bearing: 0, duration: duration * 0.6, essential: true });
            return;
          case 'overview':
            if (venue) {
              map.flyTo({ center: venue.center, zoom: venue.zoom, pitch: venue.pitch, bearing: venue.bearing, duration, essential: true });
            }
            return;
        }
      }),
    [map, venueId],
  );
}

function useMeAccuracy(map: maplibregl.Map, epoch: number): void {
  useEffect(() => {
    const apply = (): void => {
      const fix = useFriends.getState().myFix;
      source(map, SRC.meAcc)?.setData(
        fix && fix.acc > 4
          ? {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { r: Math.min(fix.acc, 400) },
                  geometry: { type: 'Point', coordinates: [fix.lng, fix.lat] },
                },
              ],
            }
          : EMPTY,
      );
    };
    apply();
    let last = useFriends.getState().myFix;
    return useFriends.subscribe((s) => {
      if (s.myFix === last) return;
      last = s.myFix;
      apply();
    });
  }, [map, epoch]);
}

function useRouteController(map: maplibregl.Map, epoch: number, styleVenue: string | null, venueId: string): void {
  const t = useStrings(strings);
  const route = useMap((s) => s.route);
  const tab = useUi((s) => s.face);
  const revision = useVenuesRevision();
  const myFix = useFriends((s) => s.myFix);
  const friendFix = useFriends((s) => (route?.target.kind === 'friend' ? (s.fixes[route.target.id] ?? null) : null));

  const target = useMemo(
    () => (route ? resolveTarget(route.target, venueId, true) : null),
    // friendFix and revision move the target.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [route, venueId, friendFix, revision],
  );

  const plan = useMemo(() => {
    const venue = venueById(venueId);
    if (!target || !venue) return null;
    return planRoute({
      venueId,
      venueCenter: venue.center,
      me: myFix ? [myFix.lng, myFix.lat] : null,
      target: target.position,
      entrances: entrancesOf(venueId),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, myFix, venueId, revision]);

  // Draw (or clear) the line.
  useEffect(() => {
    const feature: Feature<LineString> | null =
      plan && target
        ? { type: 'Feature', properties: { color: target.color }, geometry: { type: 'LineString', coordinates: plan.path } }
        : null;
    source(map, SRC.route)?.setData(feature ? { type: 'FeatureCollection', features: [feature] } : EMPTY);
  }, [map, epoch, plan, target]);

  // Publish the numbers for the banner.
  useEffect(() => {
    if (!route) return;
    useMap.getState().setRouteInfo({
      label: target?.label ?? (route.target.kind === 'pin' ? route.target.label : ''),
      color: target?.color ?? PIN_COLOR,
      distance: plan ? plan.distance : null,
      minutes: plan ? plan.minutes : null,
      fromGate: plan?.fromGate ?? null,
      awayM: plan?.awayM ?? null,
    });
  }, [route, target, plan]);

  // Arrival: one haptic, one toast, route done.
  useEffect(() => {
    if (!plan?.arrived || !target) return;
    haptic('success');
    useUi.getState().toast(t.arrived(target.label), 'ok');
    useMap.getState().clearRoute();
  }, [plan?.arrived]); // eslint-disable-line react-hooks/exhaustive-deps

  // Frame the whole route once per routeTo, after the right venue's style is in.
  const framed = useRef<object | null>(null);
  useEffect(() => {
    if (!route || !plan || styleVenue !== venueId || framed.current === route) return;
    framed.current = route;
    const bounds = pathBounds(plan.path);
    if (!bounds) return;
    const camera = map.cameraForBounds(bounds, { padding: chromePadding(map), bearing: map.getBearing(), pitch: 50, maxZoom: 18.6 });
    if (camera) map.flyTo({ ...camera, duration: reducedMotion() ? 0 : 1300, essential: true });
  }, [map, route, plan, styleVenue, venueId]);

  // Moving dashes for a few seconds when the route appears or the map is
  // uncovered. Every frame repaints the whole 3D scene, so the dashes never
  // run under a sheet, in the background, or for the length of a walk.
  const covered = useUi((st) => st.overlays.length > 0);
  useEffect(() => {
    if (!route || tab !== 'map' || covered || reducedMotion()) return;
    let i = 0;
    const started = Date.now();
    const timer = setInterval(() => {
      if (document.hidden || !map.getLayer(ROUTE_DASH_LAYER)) return;
      if (Date.now() - started > ROUTE_ANIM_MS) {
        clearInterval(timer);
        return;
      }
      i = (i + 1) % DASH_FRAMES.length;
      map.setPaintProperty(ROUTE_DASH_LAYER, 'line-dasharray', DASH_FRAMES[i]);
    }, 80);
    return () => clearInterval(timer);
  }, [map, route, tab, epoch, covered]);
}

/** Hides gate names when zoomed out, so the overview is not a wall of labels. */
function useZoomClass(map: maplibregl.Map): void {
  useEffect(() => {
    const root = map.getContainer();
    let far: boolean | null = null;
    const update = (): void => {
      const next = map.getZoom() < 16.4;
      if (next === far) return;
      far = next;
      root.classList.toggle('is-far', next);
    };
    update();
    map.on('zoom', update);
    return () => {
      map.off('zoom', update);
    };
  }, [map]);
}

export interface ControllersProps {
  map: maplibregl.Map;
  epoch: number;
  styleVenue: string | null;
  venueId: string;
}

export function Controllers({ map, epoch, styleVenue, venueId }: ControllersProps) {
  useMapTap(map);
  useCameraCommands(map, venueId);
  useMeAccuracy(map, epoch);
  useRouteController(map, epoch, styleVenue, venueId);
  useZoomClass(map);
  return null;
}
