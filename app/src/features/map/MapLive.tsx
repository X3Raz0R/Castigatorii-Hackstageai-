/** What lives on top of the 3D map once it runs: pins, the walking route and two small controls. */
import { useEffect, useMemo, useState } from 'react';
import { Flag, LocateFixed, X } from 'lucide-react';
import type { Shot } from '@shared/v2';
import { NIBIRU_ID, gatesOf, stageById, stages } from '@/data';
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
import { homeView, reducedMotion } from './engine';
import type { MapEngine } from './engine';
import { Pins } from './Pins';
import type { Pin } from './Pins';
import { mySpot, peopleOnMap, targetSpot, walkTo } from './places';
import { portalRadius, portalTop, toXY } from './scene/layout';
import type { XY } from './scene/geometry';

/** Stage and portal names appear this many zoom steps past the opening view. */
const NAMES_FROM = 0.9;
/** A tap this close to a stage or portal, in px, opens it. */
const TAP_REACH = 34;
const REPLAN_MS = 4000;

const gates = gatesOf(NIBIRU_ID);

/** Where a zone's photos stand: on open ground in front of the sight, never on top of it. */
const STACK_AT: Record<string, XY> = { galaxia: [2, -92], planete: [-62, -8], 'portal-tokyo': [-66, 178], plaja: [312, 24], centru: [24, 64] };

/** Taps that miss every pin: the nearest stage or portal under the finger. */
function placeUnder({ world }: MapEngine, x: number, y: number): { kind: 'stage' | 'gate'; id: string } | null {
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
  for (const g of gates) consider('gate', g.id, toXY(g.position), portalRadius(g));
  for (const s of stages) consider('stage', s.id, toXY(s.position), s.height / 2);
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

  useRoute(engine);

  // Bring the thing whose sheet just opened into the free part of the screen.
  useEffect(() => {
    const at = top && targetSpot(top)?.at;
    if (at) engine.focus(at);
  }, [engine, topKey]);

  useEffect(() => {
    const { map } = engine;
    const onClick = (e: { originalEvent: Event; point: { x: number; y: number } }): void => {
      if ((e.originalEvent.target as Element | null)?.closest?.('[data-pin]')) return;
      const hit = placeUnder(engine, e.point.x, e.point.y);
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
  }, [engine]);

  // Positions grow old without any message arriving.
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMinute((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const friends = useMemo(() => peopleOnMap(people, locations), [people, locations, minute]);
  const zones = useMemo(
    () =>
      ZONES.flatMap((zone) => {
        const own = shots.filter((s) => s.zoneId === zone.id);
        return own.length ? [{ zone, count: own.length, best: own.slice(0, 3).reverse() }] : [];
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
      if (route && !is(route, 'friend', guest.id) && !is(top, 'friend', guest.id)) continue;
      const name = guest.name || 'Prieten';
      out.push({
        id: `friend:${guest.id}`,
        priority: is(top, 'friend', guest.id) || is(route, 'friend', guest.id) ? 95 : 80,
        at,
        z: 3,
        size: [42, 50],
        anchor: 'bottom',
        label: name,
        onTap: tap(() => open({ kind: 'friend', guestId: guest.id })),
        node: (
          <span className="mp-friend">
            <Avatar name={name} size={38} />
          </span>
        ),
      });
    }

    for (const { zone, count, best } of route ? [] : zones) {
      out.push({
        id: `zone:${zone.id}`,
        priority: 60,
        at: STACK_AT[zone.id] ?? [zone.east, zone.north],
        size: [62, 56],
        anchor: 'bottom',
        label: `${zone.name}, ${countRo(count, 'poză', 'poze')}`,
        onTap: tap(() => open({ kind: 'zone', zoneId: zone.id })),
        node: <Stack shots={best} count={count} />,
      });
    }

    const name = (kind: 'stage' | 'gate', id: string, text: string, at: XY, z: number, priority: number): void => {
      if (is(route, kind, id)) return; // the route's own label names it
      const picked = is(top, kind, id);
      out.push({
        id: `${kind}:${id}`,
        priority: picked ? 90 : priority,
        at,
        z,
        size: [text.length * 7.6 + 22, 28],
        anchor: 'bottom',
        from: picked ? undefined : NAMES_FROM,
        label: text,
        onTap: tap(() => open({ kind: 'place', place: kind, id })),
        node: <span className="mp-name">{text}</span>,
      });
    };
    for (const s of stages) name('stage', s.id, s.name, toXY(s.position), s.height + 4, 40);
    for (const g of gates) {
      name('gate', g.id, `Portal ${g.name}`, toXY(g.position), portalTop(g) + 2, 30);
      if (!g.game || is(route, 'gate', g.id) || is(top, 'gate', g.id)) continue;
      out.push({
        id: `game:${g.id}`,
        priority: 50,
        at: toXY(g.position),
        z: portalTop(g) + 1,
        size: [30, 30],
        anchor: 'bottom',
        until: NAMES_FROM,
        label: `Portal ${g.name}, se joacă golf`,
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
      const at = friend?.at ?? (gate || stage ? toXY((gate ?? stage)!.position) : null);
      const text = `${info.label} · ${info.minutes} min`;
      if (at)
        out.push({
          id: 'route-end',
          priority: 100,
          keep: true,
          at,
          z: gate ? portalTop(gate) + 2 : stage ? stage.height + 4 : 0,
          // Under a friend's bubble, over everything else.
          size: friend ? [text.length * 8 + 30, 76] : [text.length * 8 + 30, 34],
          anchor: friend ? 'center' : 'bottom',
          label: `${text} pe jos`,
          node: <span className="mp-name mp-name--end t-num" data-under={friend ? '' : undefined}>{text}</span>,
        });
    }
    return out;
  }, [friends, zones, fix, route, info, topKey]);

  return (
    <>
      <Pins engine={engine} pins={pins} homeZoom={homeZoom} />
      <div className="mp-controls" data-chrome="">
        {away ? (
          <IconButton label="Vezi tot festivalul" variant="glass" onClick={() => engine.recentre()}>
            <LocateFixed size={21} strokeWidth={1.8} />
          </IconButton>
        ) : null}
        {route ? (
          <IconButton label="Închide traseul" variant="glass" onClick={() => useMap.getState().clearRoute()}>
            <X size={21} strokeWidth={2} />
          </IconButton>
        ) : null}
      </div>
    </>
  );
}
