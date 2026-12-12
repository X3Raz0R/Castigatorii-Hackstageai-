import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { DoorOpen, Footprints, MapPin, MapPinOff, Navigation, RotateCw, UserPlus, Users, Video } from 'lucide-react';
import type { Gate, Pov } from '@shared/contracts';
import { gateById, useVenuesRevision } from '@/data';
import { fixToLngLat, formatDistance, haversine, walkMinutes } from '@/lib/geo';
import { useLang, useStrings } from '@/lib/i18n';
import { LiveView } from '@/lib/rtc';
import { useChat } from '@/state/chat';
import { useFriends } from '@/state/friends';
import { useLink } from '@/state/link';
import { useMap } from '@/state/map';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { Avatar, Button, Chip, EmptyState, ListRow, Section, Sheet, Spinner, cx, haptic } from '@/ui';
import { FarSideVisual } from './FarSideVisual';
import {
  friendsNear,
  gatePin,
  generatedSeed,
  generatedVariant,
  initialLargePov,
  meetTargets,
  nameList,
  povSource,
} from './gateLogic';
import type { MeetTarget, PovSource } from './gateLogic';
import { PortalRing } from './PortalRing';
import { strings } from './strings';
import './portal.css';

type Strings = typeof strings.en;

/** Beyond this the user is clearly not at the venue; a walking time would be noise. */
const WALKABLE_M = 3000;

/** Data labels are English; the known sides get a translated name. */
function povLabel(t: Strings, gate: Gate, pov: Pov): string {
  if (pov.id === 'here') return t.pov.here;
  if (pov.id === 'portal') return t.pov.portal;
  if (pov.id === 'far') return gate.kind === 'city' ? gate.name : t.pov.far;
  return pov.label;
}

export function GateSheet({ gateId }: { gateId: string }) {
  const t = useStrings(strings);
  // Hackstage gates move when the first GPS fix anchors the venue.
  useVenuesRevision();
  const venueId = useMap((s) => s.venueId);
  const gate = gateById(gateId, venueId);

  if (!gate) {
    return (
      <Sheet ariaLabel={t.gate}>
        <EmptyState
          compact
          icon={<MapPinOff />}
          title={t.missingTitle}
          body={t.missingBody}
          action={
            <Button variant="secondary" onClick={() => useUi.getState().close()}>
              {t.close}
            </Button>
          }
        />
      </Sheet>
    );
  }
  // Keyed so the chosen view and the picker reset if the overlay is reused for another gate.
  return <GateBody key={`${gate.venueId}:${gate.id}`} gate={gate} />;
}

function GateBody({ gate }: { gate: Gate }) {
  const t = useStrings(strings);
  const lang = useLang();
  const link = useLink((s) => s.status);
  const myFix = useFriends((s) => s.myFix);
  const friends = useFriends((s) => s.friends);
  const fixes = useFriends((s) => s.fixes);
  // Anything stacked on top (the Portal call, a chat) pauses the views: a call
  // joining the same room with the same identity would kick this viewer out.
  const onTop = useUi((s) => {
    const top = s.overlays[s.overlays.length - 1];
    return top?.kind === 'gate' && top.gateId === gate.id;
  });

  const [large, setLarge] = useState<0 | 1>(() => initialLargePov(gate));
  const [picking, setPicking] = useState(false);

  const near = useMemo(() => friendsNear(gate.position, friends, fixes, Date.now()), [gate.position, friends, fixes]);
  const distance = myFix ? haversine(fixToLngLat(myFix), gate.position) : null;

  const largePov = gate.povs[large];
  const largeSource = povSource(largePov, link);

  const swap = () => {
    haptic('selection');
    setLarge((v) => (v === 0 ? 1 : 0));
  };

  const call = () => useUi.getState().open({ kind: 'portalCall', gateId: gate.id });

  const takeMe = () => {
    const map = useMap.getState();
    if (map.venueId !== gate.venueId) map.setVenue(gate.venueId);
    map.routeTo({ kind: 'gate', id: gate.id });
    const ui = useUi.getState();
    ui.setTab('map');
    ui.close();
  };

  return (
    <Sheet ariaLabel={gate.name}>
      <div className="pt-sheet" style={{ '--gate': gate.color } as CSSProperties}>
        <div className="pt-hero">
          <div className="pt-stage">
            {gate.povs.map((pov, i) => {
              const isLarge = i === large;
              const label = povLabel(t, gate, pov);
              return (
                <div key={pov.id} className={cx('pt-pov', isLarge ? 'is-large' : 'is-small')}>
                  <PortalRing color={gate.color} size={isLarge ? 'lg' : 'sm'}>
                    <PovView gate={gate} pov={pov} large={isLarge} active={onTop} label={t.viewOf(gate.name, label)} />
                  </PortalRing>
                  {isLarge ? null : <button type="button" className="pt-pov__swap" aria-label={t.swapTo(label)} onClick={swap} />}
                </div>
              );
            })}
          </div>
          <div className="pt-hero__caption">
            <p className="pt-hero__now t-footnote" aria-live="polite">
              <span className="pt-hero__now-dot" data-source={largeSource} aria-hidden="true" />
              {povLabel(t, gate, largePov)}
              <span className="t-3">{t.source[largeSource]}</span>
            </p>
            <p className="t-footnote t-3">{t.swapHint}</p>
          </div>
        </div>

        <div className="pt-head">
          <div className="pt-head__titles">
            <h2 className="t-title truncate">{gate.name}</h2>
            <p className="t-footnote t-2 truncate">{gate.subtitle}</p>
          </div>
          <div className="pt-head__chips">
            <Chip size="sm" dot={gate.color}>
              {t.kind[gate.kind]}
            </Chip>
            <Chip size="sm" icon={gate.role === 'entrance' ? <DoorOpen /> : <Users />}>
              {t.role[gate.role]}
            </Chip>
            {gate.callable ? (
              <Chip size="sm" tone="live" dot pulse>
                {t.source.live}
              </Chip>
            ) : null}
          </div>
        </div>

        <div className="pt-facts">
          <div className="pt-fact">
            <span className="pt-fact__icon" aria-hidden="true">
              <Footprints size={16} />
            </span>
            <div className="pt-fact__text">
              <span className="t-headline t-num truncate">{distance === null ? t.noFix : formatDistance(distance, lang)}</span>
              <span className="t-footnote t-2 truncate">
                {distance === null ? t.noFixHint : distance <= WALKABLE_M ? t.walk(walkMinutes(distance)) : t.elsewhere}
              </span>
            </div>
          </div>
          <div className="pt-fact">
            {near.length > 0 ? (
              <span className="pt-stack" aria-hidden="true">
                {near.slice(0, 3).map((f) => (
                  <Avatar key={f.profile.id} name={f.profile.name} photo={f.profile.photo} hue={f.profile.hue} size={32} />
                ))}
              </span>
            ) : (
              <span className="pt-fact__icon" aria-hidden="true">
                <Users size={16} />
              </span>
            )}
            <div className="pt-fact__text">
              <span className="t-headline t-num truncate">{near.length > 0 ? t.friendsHere(near.length) : t.noFriendsHere}</span>
              <span className="t-footnote t-2 truncate">
                {near.length > 0 ? nameList(near.map((f) => f.profile.name)) : t.noFriendsHint}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-actions">
          {gate.callable ? (
            <Button size="lg" block icon={<Video size={20} />} onClick={call}>
              {t.callPortal}
            </Button>
          ) : null}
          <div className="pt-actions__row">
            <Button
              variant="secondary"
              icon={<MapPin size={18} />}
              aria-expanded={picking}
              onClick={() => setPicking((v) => !v)}
            >
              {t.meetHere}
            </Button>
            <Button variant={gate.callable ? 'secondary' : 'primary'} icon={<Navigation size={18} />} onClick={takeMe}>
              {t.takeMe}
            </Button>
          </div>
          {gate.callable ? <p className="pt-actions__note t-footnote t-3">{t.callNote}</p> : null}
        </div>

        {picking ? <MeetPicker gate={gate} onSent={() => setPicking(false)} /> : null}
      </div>
    </Sheet>
  );
}

interface PovViewProps {
  gate: Gate;
  pov: Pov;
  large: boolean;
  /** False while another overlay covers the sheet. */
  active: boolean;
  label: string;
}

/** One point of view inside a ring: live room, bundled footage, or the generated scene. */
function PovView({ gate, pov, large, active, label }: PovViewProps) {
  const link = useLink((s) => s.status);
  const [broken, setBroken] = useState(false);
  const source: PovSource = broken ? 'generated' : povSource(pov, link);

  if (source === 'live' && pov.room) {
    return (
      <LiveView
        room={pov.room}
        // Callers publish into the Portal room too; only the kiosk is "the Portal".
        publisherPrefix={gate.callable ? 'portal:' : undefined}
        // The thumbnail stays silent: one sound source at a time.
        audio={large}
        enabled={active}
      />
    );
  }
  if (source === 'recording' && pov.src) {
    return <LoopVideo src={pov.src} playing={active} label={label} onError={() => setBroken(true)} />;
  }
  return (
    <FarSideVisual
      name={generatedSeed(gate, pov)}
      color={gate.color}
      variant={generatedVariant(gate, pov)}
      paused={!active}
      label={label}
    />
  );
}

function LoopVideo({ src, playing, label, onError }: { src: string; playing: boolean; label: string; onError(): void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (playing) el.play().catch(() => undefined);
    else el.pause();
  }, [playing]);
  return (
    <video
      ref={ref}
      className="pt-video"
      src={src}
      aria-label={label}
      loop
      muted
      playsInline
      autoPlay
      preload="metadata"
      disablePictureInPicture
      onError={onError}
    />
  );
}

/** Inline "who should meet you here": sends a pin for this gate into a conversation. */
function MeetPicker({ gate, onSent }: { gate: Gate; onSent(): void }) {
  const t = useStrings(strings);
  const me = useSession((s) => s.me?.id);
  const conversations = useChat((s) => s.conversations);
  const loading = useChat((s) => s.loading);
  const error = useChat((s) => s.error);
  const friends = useFriends((s) => s.friends);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const targets = useMemo(() => meetTargets(conversations, friends, me), [conversations, friends, me]);

  useEffect(() => {
    const chat = useChat.getState();
    if (chat.conversations.length === 0 && !chat.loading) void chat.load();
    // The sheet grows to fit; on a small phone the list may still be below the fold.
    const timer = setTimeout(() => ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 260);
    return () => clearTimeout(timer);
  }, []);

  const sendTo = async (target: MeetTarget) => {
    if (busy) return;
    const name = target.name || t.group;
    setBusy(target.key);
    try {
      const chat = useChat.getState();
      const convId = target.convId ?? (target.userId ? (await chat.openDm(target.userId)).id : null);
      if (!convId) throw new Error('no conversation');
      // Optimistic: the outbox delivers it, now or when the link returns.
      chat.send(convId, gatePin(gate));
      haptic('success');
      const offline = useLink.getState().status === 'offline';
      useUi.getState().toast(offline ? t.pinQueued(name) : t.pinSent(name), 'ok');
      onSent();
    } catch {
      haptic('error');
      useUi.getState().toast(t.pinFailed, 'error');
      setBusy(null);
    }
  };

  let content;
  if (targets.length > 0) {
    content = (
      <Section title={t.sendPinTo}>
        {targets.map((target) => {
          const name = target.name || t.group;
          return (
            <ListRow
              key={target.key}
              leading={
                <Avatar
                  name={name}
                  photo={target.profile?.photo}
                  hue={target.profile?.hue ?? (target.group ? 210 : 20)}
                  size="sm"
                />
              }
              title={name}
              subtitle={target.group ? t.members(target.members) : target.convId ? undefined : t.newChat}
              value={busy === target.key ? <Spinner size={18} /> : undefined}
              chevron={false}
              disabled={busy !== null && busy !== target.key}
              onPress={() => void sendTo(target)}
            />
          );
        })}
      </Section>
    );
  } else if (loading) {
    content = <EmptyState compact busy title={t.loadingChats} />;
  } else if (error) {
    content = (
      <EmptyState
        compact
        tone="offline"
        icon={<RotateCw />}
        title={t.chatsFailed}
        body={t.chatsFailedHint}
        action={
          <Button variant="secondary" size="sm" onClick={() => void useChat.getState().load()}>
            {t.retry}
          </Button>
        }
      />
    );
  } else {
    content = (
      <EmptyState
        compact
        icon={<UserPlus />}
        title={t.nobody}
        body={t.nobodyHint}
        action={
          <Button variant="secondary" size="sm" onClick={() => useUi.getState().open({ kind: 'addFriend' })}>
            {t.addFriend}
          </Button>
        }
      />
    );
  }

  return (
    <div ref={ref} className="pt-picker">
      {content}
    </div>
  );
}
