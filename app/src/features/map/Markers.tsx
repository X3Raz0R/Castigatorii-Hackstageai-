/**
 * Everything tappable on the map, as DOM markers: stages, gates, friends, me.
 * Each marker subscribes to just the slice it needs, so a friend's new fix
 * re-renders one bubble and nothing else.
 */
import { memo, useEffect, useMemo, useState } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { LOCATION_STALE_MS } from '@shared/contracts';
import type { Friend, Gate, Stage } from '@shared/contracts';
import { getHackstageAnchor, gatesOf, nowPlaying, stagesOf, useVenuesRevision } from '@/data';
import { FriendBubble } from '@/features/friends/FriendBubble';
import { GateBubble } from '@/features/portal/GateBubble';
import { STAGE_BUBBLE_RING, StageBubble } from '@/features/stage/StageBubble';
import { useFriends } from '@/state/friends';
import { useMap } from '@/state/map';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { haptic } from '@/ui';
import { MapMarker } from './MapMarker';
import { gateLift, stageLift } from './scene/pois';

const STAGE_OFFSET: [number, number] = [0, -STAGE_BUBBLE_RING / 2];
const NO_OFFSET: [number, number] = [0, 0];

// ───────────────────────────── stages ────────────────────────────────

/** Re-evaluates who is on now once a minute (slots are tens of minutes long). */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** The exact product rule: tap plays, second tap opens; long-press always opens. */
function tapStage(stage: Stage): void {
  const player = usePlayer.getState();
  const map = useMap.getState();
  const again =
    player.stageId === stage.id || (map.selected?.kind === 'stage' && map.selected.id === stage.id);
  if (again) {
    useUi.getState().open({ kind: 'stage', stageId: stage.id });
    return;
  }
  map.select({ kind: 'stage', id: stage.id });
  const on = nowPlaying(stage.id);
  if (on) {
    haptic('light');
    player.play(stage.id, on.artist.id);
  } else {
    useUi.getState().open({ kind: 'stage', stageId: stage.id });
  }
}

function longPressStage(stage: Stage): void {
  haptic('medium');
  useMap.getState().select({ kind: 'stage', id: stage.id });
  useUi.getState().open({ kind: 'stage', stageId: stage.id });
}

const StageMarker = memo(function StageMarker({ map, stage, now }: { map: maplibregl.Map; stage: Stage; now: number }) {
  const playing = usePlayer((s) => s.stageId === stage.id);
  const artist = useMemo(() => nowPlaying(stage.id, now)?.artist ?? null, [stage.id, now]);
  const live = stage.povs.some((p) => p.kind === 'live');
  return (
    <MapMarker
      map={map}
      lngLat={stage.position}
      anchor="top"
      offset={STAGE_OFFSET}
      lift={stageLift(stage)}
      z={playing ? 40 : 20}
      label={stage.name}
      onTap={() => tapStage(stage)}
      onLongPress={() => longPressStage(stage)}
    >
      <StageBubble stage={stage} artist={artist} playing={playing} live={live} />
    </MapMarker>
  );
});

// ───────────────────────────── gates ─────────────────────────────────

const GateMarker = memo(function GateMarker({ map, gate }: { map: maplibregl.Map; gate: Gate }) {
  const selected = useMap((s) => s.selected?.kind === 'gate' && s.selected.id === gate.id);
  return (
    <MapMarker
      map={map}
      lngLat={gate.position}
      anchor="center"
      offset={NO_OFFSET}
      lift={gateLift(gate)}
      z={selected ? 35 : gate.callable ? 15 : 10}
      label={gate.name}
      className={gate.role === 'entrance' ? 'mp-marker--entrance' : 'mp-marker--meeting'}
      onTap={() => {
        haptic('light');
        useMap.getState().select({ kind: 'gate', id: gate.id });
        useUi.getState().open({ kind: 'gate', gateId: gate.id });
      }}
    >
      <GateBubble gate={gate} selected={selected} />
    </MapMarker>
  );
});

// ───────────────────────────── friends ───────────────────────────────

const FriendMarker = memo(function FriendMarker({ map, friend }: { map: maplibregl.Map; friend: Friend }) {
  const id = friend.profile.id;
  const fix = useFriends((s) => s.fixes[id] ?? null);
  const selected = useMap((s) => s.selected?.kind === 'friend' && s.selected.id === id);
  const [stale, setStale] = useState(() => !fix || Date.now() - fix.ts > LOCATION_STALE_MS);

  // Flip to "stale" exactly when the fix gets too old, without polling.
  useEffect(() => {
    if (!fix) {
      setStale(true);
      return;
    }
    const left = fix.ts + LOCATION_STALE_MS - Date.now();
    setStale(left <= 0);
    if (left <= 0) return;
    const timer = setTimeout(() => setStale(true), left + 50);
    return () => clearTimeout(timer);
  }, [fix]);

  if (!fix) return null;
  return (
    <MapMarker
      map={map}
      lngLat={[fix.lng, fix.lat]}
      animate
      z={selected ? 60 : stale ? 25 : 50}
      label={friend.profile.name}
      onTap={() => {
        haptic('light');
        useMap.getState().select({ kind: 'friend', id });
        useUi.getState().open({ kind: 'friend', userId: id });
      }}
    >
      <FriendBubble profile={friend.profile} fix={fix} stale={stale} selected={selected} />
    </MapMarker>
  );
});

// ───────────────────────────── me ────────────────────────────────────

function MeMarker({ map }: { map: maplibregl.Map }) {
  const fix = useFriends((s) => s.myFix);
  if (!fix) return null;
  const heading = typeof fix.heading === 'number' && Number.isFinite(fix.heading) ? fix.heading : null;
  return (
    <MapMarker
      map={map}
      lngLat={[fix.lng, fix.lat]}
      animate
      z={70}
      rotation={heading ?? 0}
      rotationAlignment="map"
    >
      <div className="mp-me" aria-hidden="true">
        {heading !== null ? <span className="mp-me__cone" /> : null}
        <span className="mp-me__pulse" />
        <span className="mp-me__dot" />
      </div>
    </MapMarker>
  );
}

// ───────────────────────────── all ───────────────────────────────────

export function Markers({ map, venueId }: { map: maplibregl.Map; venueId: string }) {
  const revision = useVenuesRevision();
  const now = useMinute();
  const friends = useFriends((s) => s.friends);
  const accepted = useMemo(() => friends.filter((f) => f.status === 'accepted'), [friends]);
  // Without an anchor the hackstage objects sit at a placeholder; do not show them.
  const placed = venueId !== 'hackstage' || getHackstageAnchor() !== null;
  const stages = useMemo(() => (placed ? stagesOf(venueId) : []), [venueId, placed, revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const gates = useMemo(() => (placed ? gatesOf(venueId) : []), [venueId, placed, revision]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {gates.map((g) => (
        <GateMarker key={`${venueId}:${g.id}:${revision}`} map={map} gate={g} />
      ))}
      {stages.map((s) => (
        <StageMarker key={`${s.id}:${revision}`} map={map} stage={s} now={now} />
      ))}
      {accepted.map((f) => (
        <FriendMarker key={f.profile.id} map={map} friend={f} />
      ))}
      <MeMarker map={map} />
    </>
  );
}
