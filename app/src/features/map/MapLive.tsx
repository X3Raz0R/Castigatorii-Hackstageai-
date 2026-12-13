/** What lives on top of the 3D map once it runs: pins, the walking route and two small controls. */
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Flag, LocateFixed, Search, X } from 'lucide-react';
import type { Guest, Shot } from '@shared/v2';
import { NIBIRU_ID, UNIT_M, festivalMinute, gateTitle, gatesOf, liveSets, placeById, stageById, stages } from '@/data';
import type { Place } from '@/data';
import { ZONES } from '@/data/zones';
import { countRo } from '@/features/albums/layout';
import { ShotImage } from '@/features/albums/ShotImage';
import { useMyLocation } from '@/lib/location';
import { useCrew } from '@/state/crew';
import { useMap } from '@/state/map';
import type { MapTarget } from '@/state/map';
import { useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Avatar, IconButton, haptic } from '@/ui';
import { CategoryDot } from './categories';
import { homeView, reducedMotion } from './engine';
import type { MapEngine } from './engine';
import { Pins } from './Pins';
import type { Pin } from './Pins';
import { mySpot, peopleOnMap, targetSpot, walkTo } from './places';
import { STANDS, WHEEL, drawn, portalMiddle, portalTop, toXY } from './scene/layout';
import type { XY } from './scene/geometry';
import { listed } from './search';
import type { Filter } from './search';
import { SearchSheet } from './SearchSheet';

/** Stage and portal names appear this many zoom steps past the opening view. */
const NAMES_FROM = 0.6;
/** A tap this close to a stage or portal, in px, opens it. */
const TAP_REACH = 34;
const REPLAN_MS = 4000;

const gates = gatesOf(NIBIRU_ID);

/** Icons of stands show from here, their names from a little closer. */
const ICONS_FROM = 1;
const STAND_NAMES_FROM = 1.7;

/** Where a zone's photos stand (metres): beside the sight, never on top of it. */
const STACK_AT: Record<string, XY> = { galaxia: drawn([-96, -104]), planete: drawn([-176, 24]), 'portal-tokyo': drawn([-52, -44]), plaja: drawn([262, -330]), centru: drawn([66, 38]) };

/** The sights people look for by name; everything else is a small icon first. */
const SIGHTS: Record<string, number> = { 'roata-panoramica': WHEEL.hub + WHEEL.radius + 1, 'muzeul-planetelor': 9, 'hype-play': 7, 'poarta-acces-1': 15, 'poarta-acces-2': 7, 'mina-square': 6, pendul: 14, 'fly-tower': 21 };
const standHeight = new Map(STANDS.map((s) => [s.id, s.h + 0.8]));
const spots = listed.filter((p) => !['transport', 'beach'].includes(p.category) || p.id === 'plaja').map((p) => ({ place: p, at: drawn([p.east, p.north]), z: SIGHTS[p.id] ?? standHeight.get(p.id) ?? 4 }));
/** What you look for in a hurry wins the space. */
const URGENT = new Set<Place['category']>(['wc', 'medical', 'entrance', 'info']);

/** Taps that miss every pin: the nearest stage, portal or (close up) stand under the finger. */
function placeUnder({ world, map }: MapEngine, homeZoom: number, filter: Filter | null, x: number, y: number): { kind: 'stage' | 'gate'; id: string } | null {
  let best: { kind: 'stage' | 'gate'; id: string } | null = null;
  let bestGap = 1;
  const consider = (kind: 'stage' | 'gate', id: string, at: XY, middle: number): void => {
    const foot = world.project(at[0], at[1], 0);
    const p = world.project(at[0], at[1], middle);
    const gap = Math.hypot(p.x - x, p.y - y) / Math.max(TAP_REACH, Math.hypot(foot.x - p.x, foot.y - p.y) * 1.5);
    if (gap < bestGap) {
      best = { kind, id };
      bestGap = gap;
    }
  };
  if (filter) for (const { place, at, z } of spots) if (place.category === filter) consider('stage', place.id, at, z);
  if (best) return best;
  for (const g of gates) consider('gate', g.id, toXY(g.position), portalMiddle(g));
  for (const s of stages) consider('stage', s.id, toXY(s.position), s.height / UNIT_M / 2);
  consider('stage', 'roata-panoramica', [WHEEL.x, WHEEL.y], WHEEL.hub);
  if (best || map.getZoom() < homeZoom + NAMES_FROM) return best;
  for (const { place, at, z } of spots) consider('stage', place.id, at, z / 2);
  return best;
}

/** Follows `useMap.route`: draws the line, measures it, keeps it up to date while walking. */
function useRoute(engine: MapEngine): void {
  const route = useMap((s) => s.route);
  useEffect(() => {
    if (!route) return;
    let drawn: XY[] | null = null;
    const plan = (): void => {
      const walk = walkTo(route);
      const { setRouteInfo, clearRoute } = useMap.getState();
      if (!walk) {
        clearRoute();
        return;
      }
      if (walk.arrived) {
        haptic('success');
        useUi.getState().toast(`Ai ajuns la ${walk.label}`, 'ok');
        clearRoute();
        return;
      }
      setRouteInfo({ label: walk.label, minutes: walk.minutes, metres: walk.metres, simulated: walk.simulated });
      const path = walk.path.map(toXY);
      const far = (a: XY, b: XY): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) > 4;
      if (drawn && !far(path[0], drawn[0]) && !far(path[path.length - 1], drawn[drawn.length - 1])) return;
      engine.world.setRoute(path, drawn === null && !reducedMotion());
      if (drawn === null) engine.frame(walk.path);
      drawn = path;
    };
    plan();
    const timer = setInterval(plan, REPLAN_MS);
    return () => {
      clearInterval(timer);
      engine.forget();
      engine.world.setRoute(null);
    };
  }, [engine, route]);
}

/** The stage, portal or friend whose sheet is on top. */
function useTop(): MapTarget | null {
  const o = useUi((s) => s.overlays[s.overlays.length - 1]);
  if (o?.kind === 'place') return { kind: o.place, id: o.id };
  if (o?.kind === 'friend') return { kind: 'friend', id: o.guestId };
  return null;
}

/** Sample people have a bundled portrait; everyone else, and a portrait still loading, shows initials. */
function Face({ guest, name }: { guest: Guest; name: string }) {
  const src = guest.id.startsWith('sample:') ? `/samples/friends/${fold(name)}.webp` : '';
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => setLoaded(true);
    img.src = src;
    return () => {
      img.onload = null;
    };
  }, [src]);
  return (
    <span className="mp-friend">
      <Avatar name={name} photo={loaded ? src : ''} size={FACE_PX} />
    </span>
  );
}
const fold = (name: string): string => name.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
const FACE_PX = 46;

function Stack({ shots, count }: { shots: Shot[]; count: number }) {
  return (
    <span className="mp-stack">
      {shots.map((s) => (
        <span key={s.id} className="mp-stack__card">
          <ShotImage shot={s} />
        </span>
      ))}
      <span className="mp-stack__count t-num">{count}</span>
    </span>
  );
}

const { open } = useUi.getState();
const tap = (fn: () => void) => () => {
  haptic('light');
  fn();
};

export function MapLive({ engine }: { engine: MapEngine }) {
  const people = useCrew((s) => s.people);
  const locations = useCrew((s) => s.locations);
  const shots = useShots((s) => s.shots);
  const fix = useMyLocation((s) => s.fix);
  const route = useMap((s) => s.route);
  const info = useMap((s) => s.routeInfo);
  const top = useTop();
  const topKey = top ? `${top.kind}:${top.id}` : '';
  const [homeZoom] = useState(() => homeView(engine.map.getContainer().clientWidth).zoom);
  const [away, setAway] = useState(false);
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<Filter | null>(null);

  useRoute(engine);

  // Bring the thing whose sheet just opened into the free part of the screen.
  useEffect(() => {
    const at = top && targetSpot(top)?.at;
    if (!at) return;
    engine.focus(at);
    return () => engine.forget();
  }, [engine, topKey]);

  useEffect(() => {
    const { map } = engine;
    const onClick = (e: { originalEvent: Event; point: { x: number; y: number } }): void => {
      if ((e.originalEvent.target as Element | null)?.closest?.('[data-pin]')) return;
      const hit = placeUnder(engine, homeZoom, filter, e.point.x, e.point.y);
      if (!hit) return;
      haptic('light');
      open({ kind: 'place', place: hit.kind, id: hit.id });
    };
    const onEnd = (): void => setAway(engine.isAway());
    map.on('click', onClick);
    map.on('moveend', onEnd);
    return () => {
      map.off('click', onClick);
      map.off('moveend', onEnd);
    };
  }, [engine, homeZoom, filter]);

  // Positions grow old without any message arriving.
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMinute((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const friends = useMemo(() => peopleOnMap(people, locations), [people, locations, minute]);
  const live = useMemo(() => new Map(liveSets(festivalMinute(new Date())).map((s) => [s.stageId, s.artist])), [minute]);
  const zones = useMemo(
    () =>
      ZONES.flatMap((zone) => {
        const own = shots.filter((s) => s.zoneId === zone.id);
        return own.length ? [{ zone, count: own.length, best: own.slice(0, 2).reverse() }] : [];
      }),
    [shots],
  );

  const pins = useMemo(() => {
    const is = (t: MapTarget | null, kind: MapTarget['kind'], id: string): boolean => t?.kind === kind && t.id === id;
    const me = mySpot(fix);
    const out: Pin[] = [
      { id: 'me', priority: 70, at: me.xy, size: [26, 26], anchor: 'center', label: me.simulated ? 'Tu, poziție simulată' : 'Tu', node: <span className="mp-me" /> },
    ];

    for (const { guest, at } of friends) {
      // While walking somewhere, only the walk and its end matter.
      if ((route || filter) && !is(route, 'friend', guest.id) && !is(top, 'friend', guest.id)) continue;
      const name = guest.name || 'Prieten';
      out.push({
        id: `friend:${guest.id}`,
        priority: is(top, 'friend', guest.id) || is(route, 'friend', guest.id) ? 95 : 80,
        at,
        z: 3,
        size: [FACE_PX + 5, FACE_PX + 5],
        anchor: 'bottom',
        label: name,
        onTap: tap(() => open({ kind: 'friend', guestId: guest.id })),
        node: <Face guest={guest} name={name} />,
      });
    }

    for (const { zone, count, best } of route || filter ? [] : zones) {
      out.push({
        id: `zone:${zone.id}`,
        priority: 60,
        at: STACK_AT[zone.id] ?? drawn([zone.east, zone.north]),
        size: [68, 60],
        anchor: 'bottom',
        label: `${zone.name}, ${countRo(count, 'poză', 'poze')}`,
        onTap: tap(() => open({ kind: 'zone', zoneId: zone.id })),
        node: <Stack shots={best} count={count} />,
      });
    }

    const name = (kind: 'stage' | 'gate', id: string, text: string, at: XY, z: number, priority: number): void => {
      if (is(route, kind, id)) return; // the route's own label names it
      const picked = is(top, kind, id);
      if (filter && filter !== kind && !picked) return;
      out.push({
        id: `${kind}:${id}`,
        priority: picked ? 90 : priority,
        at,
        z,
        size: [text.length * 7.6 + 22, 28],
        anchor: 'bottom',
        from: picked || filter === kind ? undefined : NAMES_FROM,
        label: text,
        onTap: tap(() => open({ kind: 'place', place: kind, id })),
        node: <span className="mp-name">{text}</span>,
      });
    };
    for (const s of stages) {
      const artist = live.get(s.id);
      const at = toXY(s.position);
      const z = s.height / UNIT_M + 3;
      if (!artist || is(route, 'stage', s.id)) {
        name('stage', s.id, s.name, at, z, 40);
        continue;
      }
      out.push({
        id: `live:${s.id}`,
        priority: is(top, 'stage', s.id) ? 90 : 85,
        at,
        z,
        size: [Math.max(artist.length * 7.7 + 18, s.name.length * 6.1) + 24, 42],
        anchor: 'bottom',
        label: `${artist} cântă acum la ${s.name}`,
        onTap: tap(() => open({ kind: 'place', place: 'stage', id: s.id })),
        node: (
          <span className="mp-on">
            <span className="mp-on__artist">
              <i className="mp-pulse" aria-hidden="true" />
              {artist}
            </span>
            <span className="mp-on__stage">{s.name}</span>
          </span>
        ),
      });
    }
    for (const { place, at, z } of spots) {
      const picked = is(top, 'stage', place.id);
      const wanted = filter === place.category;
      if (is(route, 'stage', place.id) || (filter && !wanted && !picked)) continue;
      const sight = place.id in SIGHTS;
      out.push({
        id: `stand:${place.id}`,
        priority: picked ? 90 : wanted ? 60 : sight ? 35 : URGENT.has(place.category) ? 28 : 20,
        at,
        z,
        size: [24, 24],
        wide: { from: picked ? -9 : wanted ? 0.5 : sight ? NAMES_FROM : STAND_NAMES_FROM, size: [place.name.length * 6.9 + 42, 28] },
        anchor: 'bottom',
        from: picked || wanted ? undefined : sight ? NAMES_FROM : ICONS_FROM,
        label: place.name,
        onTap: tap(() => open({ kind: 'place', place: 'stage', id: place.id })),
        node: (
          <span className="mp-stand-pin">
            <CategoryDot category={place.category} size={22} />
            <span className="mp-stand-pin__name">{place.name}</span>
          </span>
        ),
      });
    }
    for (const g of gates) {
      name('gate', g.id, gateTitle(g), toXY(g.position), portalTop(g) + 2, 30);
      if (filter || !g.game || is(route, 'gate', g.id) || is(top, 'gate', g.id)) continue;
      out.push({
        id: `game:${g.id}`,
        priority: 50,
        at: toXY(g.position),
        z: portalTop(g) + 1,
        size: [30, 30],
        anchor: 'bottom',
        until: NAMES_FROM,
        label: `${gateTitle(g)}, se joacă golf`,
        onTap: tap(() => open({ kind: 'place', place: 'gate', id: g.id })),
        node: (
          <span className="mp-game">
            <Flag size={15} strokeWidth={2.2} aria-hidden="true" />
          </span>
        ),
      });
    }

    if (route && info) {
      const gate = route.kind === 'gate' ? gates.find((g) => g.id === route.id) : undefined;
      const stage = route.kind === 'stage' ? stageById(route.id) : undefined;
      const friend = route.kind === 'friend' ? friends.find((f) => f.guest.id === route.id) : undefined;
      const stand = route.kind === 'stage' && !stage ? placeById(route.id) : undefined;
      const at = friend?.at ?? (gate || stage ? toXY((gate ?? stage)!.position) : stand ? drawn([stand.east, stand.north]) : null);
      const text = `${info.label} · ${info.minutes} min`;
      if (at)
        out.push({
          id: 'route-end',
          priority: 100,
          keep: true,
          // On the steps of a portal, at the foot of a stage, under a friend's bubble.
          at: gate && typeof at !== 'function' ? [at[0] + Math.sin((gate.facing * Math.PI) / 180) * gate.radius * 1.15, at[1] + Math.cos((gate.facing * Math.PI) / 180) * gate.radius * 1.15] : at,
          size: friend ? [text.length * 8.4 + 34, 76] : [text.length * 8.4 + 34, 36],
          anchor: 'center',
          label: `${text} pe jos`,
          node: <span className="mp-name mp-name--end t-num" data-under={friend ? '' : undefined}>{text}</span>,
        });
    }
    return out;
  }, [friends, zones, live, filter, fix, route, info, topKey]);

  return (
    <>
      <Pins engine={engine} pins={pins} homeZoom={homeZoom} />
      <div className="mp-controls" data-chrome="">
        <IconButton label="Caută la festival" variant="glass" active={filter !== null} onClick={() => setSearching(true)}>
          <Search size={21} strokeWidth={1.9} />
        </IconButton>
        {away ? (
          <IconButton label="Vezi tot festivalul" variant="glass" onClick={() => engine.recentre()}>
            <LocateFixed size={21} strokeWidth={1.8} />
          </IconButton>
        ) : null}
        {route || filter ? (
          <IconButton
            label={route ? 'Închide traseul' : 'Arată tot'}
            variant="glass"
            onClick={() => {
              useMap.getState().clearRoute();
              setFilter(null);
            }}
          >
            <X size={21} strokeWidth={2} />
          </IconButton>
        ) : null}
      </div>
      <AnimatePresence>{searching ? <SearchSheet key="search" filter={filter} onFilter={setFilter} onClose={() => setSearching(false)} /> : null}</AnimatePresence>
    </>
  );
}
