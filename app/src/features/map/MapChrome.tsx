/**
 * Glass chrome floating over the map: venue switcher, route banner, status
 * chips, compass + recenter, and the crew strip above the tab bar.
 */
import { memo, useEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CloudOff, LocateFixed, MapPin, Music2, Navigation, Navigation2, UserPlus, X } from 'lucide-react';
import type * as maplibregl from 'maplibre-gl';
import { LOCATION_STALE_MS } from '@shared/contracts';
import type { Friend } from '@shared/contracts';
import { HACKSTAGE_ID, NIBIRU_ID } from '@/data';
import { formatDistance, haversine } from '@/lib/geo';
import { useLang, useStrings } from '@/lib/i18n';
import { useFriends } from '@/state/friends';
import { mapCamera, useMap } from '@/state/map';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { Avatar, Chip, IconButton, Segmented, haptic, spring } from '@/ui';
import { strings } from './strings';

const pop = {
  initial: { opacity: 0, y: -8, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -8, scale: 0.97 },
  transition: spring,
} as const;

// ───────────────────────────── top ───────────────────────────────────

function VenueSwitch({ venueId }: { venueId: string }) {
  const t = useStrings(strings);
  return (
    <Segmented
      className="mp-venue"
      variant="glass"
      size="sm"
      block={false}
      label={t.venueSwitch}
      value={venueId === HACKSTAGE_ID ? HACKSTAGE_ID : NIBIRU_ID}
      options={[
        { value: NIBIRU_ID, label: t.venueNibiru },
        { value: HACKSTAGE_ID, label: t.venueHackstage },
      ]}
      onChange={(id) => {
        usePlayer.getState().stop();
        useMap.getState().setVenue(id);
      }}
    />
  );
}

function RouteBanner() {
  const t = useStrings(strings);
  const lang = useLang();
  const route = useMap((s) => s.route);
  const info = useMap((s) => s.routeInfo);
  const color = info?.color ?? 'var(--ember)';
  const label = info?.label ?? '';
  let detail: string;
  if (!info) detail = t.measuring;
  else if (info.distance === null || info.minutes === null) detail = t.targetUnknown;
  else {
    detail = t.walk(formatDistance(info.distance, lang), info.minutes);
    if (info.fromGate) detail += ` · ${t.fromGate(info.fromGate)}`;
  }
  return (
    <AnimatePresence initial={false}>
      {route ? (
    <motion.div key="route" className="mp-route glass" style={{ '--route': color } as CSSProperties} {...pop} role="status">
      <button
        type="button"
        className="mp-route__main"
        onClick={() => {
          haptic('light');
          if (route) mapCamera.send({ type: 'focus', ref: route.target });
        }}
      >
        <span className="mp-route__icon" aria-hidden="true">
          <Navigation2 size={18} strokeWidth={2.4} />
        </span>
        <span className="mp-route__text">
          <span className="mp-route__label t-headline truncate">{t.routeTo(label)}</span>
          <span className="mp-route__detail t-footnote t-num truncate">{detail}</span>
        </span>
      </button>
      <IconButton
        label={t.cancelRoute}
        variant="plain"
        size={36}
        onClick={() => useMap.getState().clearRoute()}
      >
        <X size={18} strokeWidth={2.4} />
      </IconButton>
    </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function AwayChip({ venueId }: { venueId: string }) {
  const t = useStrings(strings);
  const lang = useLang();
  const awayM = useMap((s) => (s.route ? (s.routeInfo?.awayM ?? null) : null));
  const show = awayM !== null && awayM >= 1000;
  const text = show ? t.away(formatDistance(awayM, lang)) : '';
  return (
    <AnimatePresence initial={false}>
      {show ? (
    <motion.div key="away" {...pop} className="mp-chipwrap">
      {venueId === NIBIRU_ID ? (
        // Status and action apart: one long truncated chip cut off the part you tap.
        <div className="mp-chiprow">
          <Chip glass tone="warn" icon={<MapPin size={14} />}>
            {text}
          </Chip>
          <Chip
            glass
            tone="accent"
            selected
            ariaLabel={t.switchToHackstage}
            onPress={() => useMap.getState().setVenue(HACKSTAGE_ID)}
          >
            {t.switchToHackstageShort}
          </Chip>
        </div>
      ) : (
        <Chip glass tone="warn" icon={<MapPin size={14} />}>
          {text}
        </Chip>
      )}
    </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function PlayingHint() {
  const t = useStrings(strings);
  const playing = usePlayer((s) => s.stageId !== null);
  const tab = useUi((s) => s.tab);
  return (
    <AnimatePresence initial={false}>
      {playing && tab === 'map' ? (
        <motion.div key="playing" {...pop} className="mp-chipwrap">
          <Chip glass size="sm" icon={<Music2 size={13} />}>
            {t.tapToStop}
          </Chip>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

// ───────────────────────────── controls ──────────────────────────────

function Compass({ map }: { map: maplibregl.Map | null }) {
  const t = useStrings(strings);
  const needle = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!map) return;
    // Direct DOM write on every rotate frame: no React render in the loop.
    const update = (): void => {
      if (needle.current) needle.current.style.transform = `rotate(${-map.getBearing()}deg)`;
    };
    update();
    map.on('rotate', update);
    return () => {
      map.off('rotate', update);
    };
  }, [map]);
  return (
    <IconButton
      label={t.compass}
      onClick={() => {
        if (!map) return;
        mapCamera.send({ type: Math.abs(map.getBearing()) > 1 ? 'north' : 'overview' });
      }}
    >
      <span ref={needle} className="mp-compass" aria-hidden="true">
        <Navigation size={18} strokeWidth={2.2} />
      </span>
    </IconButton>
  );
}

function Controls({ map }: { map: maplibregl.Map | null }) {
  const t = useStrings(strings);
  const hasFix = useFriends((s) => s.myFix !== null);
  return (
    <div className="mp-controls">
      <Compass map={map} />
      <IconButton label={t.recenter} onClick={() => mapCamera.send({ type: 'me' })} active={false}>
        <LocateFixed size={19} strokeWidth={2.2} className={hasFix ? 'mp-locate is-on' : 'mp-locate'} />
      </IconButton>
    </div>
  );
}

// ───────────────────────────── crew strip ────────────────────────────

const CrewItem = memo(function CrewItem({ friend }: { friend: Friend }) {
  const t = useStrings(strings);
  const lang = useLang();
  const id = friend.profile.id;
  const fix = useFriends((s) => s.fixes[id] ?? null);
  const me = useFriends((s) => s.myFix);
  const distance = fix && me ? formatDistance(haversine([me.lng, me.lat], [fix.lng, fix.lat]), lang) : null;
  const stale = !fix || Date.now() - fix.ts > LOCATION_STALE_MS;
  const first = friend.profile.name.trim().split(/\s+/)[0] ?? friend.profile.name;
  return (
    <motion.button
      type="button"
      className="mp-crew__item"
      whileTap={{ scale: 0.92 }}
      transition={spring}
      aria-label={t.friendAria(friend.profile.name, distance)}
      onClick={() => {
        haptic('light');
        if (!fix) {
          useUi.getState().open({ kind: 'friend', userId: id });
          return;
        }
        useMap.getState().select({ kind: 'friend', id });
        mapCamera.send({ type: 'focus', ref: { kind: 'friend', id } });
      }}
    >
      <Avatar name={friend.profile.name} photo={friend.profile.photo} hue={friend.profile.hue} size={36} ring status={stale ? 'stale' : 'online'} />
      <span className="mp-crew__name truncate">{first}</span>
      <span className="mp-crew__dist t-num truncate">{distance ?? (fix ? '' : t.noLocation)}</span>
    </motion.button>
  );
});

function CrewStrip() {
  const t = useStrings(strings);
  const friends = useFriends((s) => s.friends);
  const loading = useFriends((s) => s.loading);
  const accepted = useMemo(() => friends.filter((f) => f.status === 'accepted'), [friends]);
  if (accepted.length === 0) {
    if (loading) return null;
    return (
      <div className="mp-crew-empty">
        <Chip glass icon={<UserPlus size={15} />} onPress={() => useUi.getState().open({ kind: 'addFriend' })}>
          {t.addFriends}
        </Chip>
      </div>
    );
  }
  return (
    <nav className="mp-crew glass" aria-label={t.crew}>
      <div className="mp-crew__scroll">
        {accepted.map((f) => (
          <CrewItem key={f.profile.id} friend={f} />
        ))}
      </div>
    </nav>
  );
}

// ───────────────────────────── all ───────────────────────────────────

export interface MapChromeProps {
  map: maplibregl.Map | null;
  venueId: string;
  tilesOffline: boolean;
}

export function MapChrome({ map, venueId, tilesOffline }: MapChromeProps) {
  const t = useStrings(strings);
  return (
    <>
      <div className="mp-top">
        <VenueSwitch venueId={venueId} />
        <RouteBanner />
        <AwayChip venueId={venueId} />
        <AnimatePresence initial={false}>
          {tilesOffline ? (
            <motion.div key="tiles" {...pop} className="mp-chipwrap">
              <Chip glass size="sm" icon={<CloudOff size={13} />}>
                {t.tilesOffline}
              </Chip>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <PlayingHint />
      </div>
      <div className="mp-bottom">
        <Controls map={map} />
        <CrewStrip />
      </div>
    </>
  );
}
