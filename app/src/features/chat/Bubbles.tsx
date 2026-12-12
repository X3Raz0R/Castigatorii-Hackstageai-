import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Check, CircleAlert, Clock, CloudOff, Download, MapPin, Navigation, Pause, Play } from 'lucide-react';
import type { LinkStatus, LngLat, Message, MessageBody, Profile } from '@shared/contracts';
import { gateById, stageById, useVenuesRevision, venueById } from '@/data';
import { formatDistance, haversine, walkMinutes } from '@/lib/geo';
import type { Lang } from '@/lib/i18n';
import { useChat } from '@/state/chat';
import { useFriends } from '@/state/friends';
import { useMap } from '@/state/map';
import { useUi } from '@/state/ui';
import { Avatar, Button, Spinner, cx, haptic, spring } from '@/ui';
import { fitWithin } from './image';
import { sanitisePeaks } from './peaks';
import { useSavedPhotos } from './sendPhoto';
import type { ChatStrings } from './strings';
import { clockTime, firstName, formatDuration } from './timeline';
import type { GroupItem } from './timeline';
import { toggleVoice, useVoice } from './voicePlayer';

type PhotoBody = Extract<MessageBody, { kind: 'photo' }>;
type VoiceBody = Extract<MessageBody, { kind: 'voice' }>;
type PinBody = Extract<MessageBody, { kind: 'pin' }>;

/** Longer side of a photo bubble, in px. */
const PHOTO_BOX = 248;
/** Further than this and "x min walk" stops being useful (a pin in the other venue). */
const WALKABLE_M = 5000;

// ─────────────────────────────── status ──────────────────────────────

function StatusLine({ message, link, t }: { message: Message; link: LinkStatus; t: ChatStrings }) {
  const savedHow = useSavedPhotos((s) => s.byId[message.id]);
  const { status, body } = message;

  if (status === 'failed') {
    return (
      <div className="chat-status is-failed t-footnote" role="alert">
        <CircleAlert size={13} strokeWidth={2.4} aria-hidden="true" />
        <span>{t.statusFailed}</span>
        <button type="button" className="chat-status__action" onClick={() => useChat.getState().retry(message.id)}>
          {t.retrySend}
        </button>
        <button
          type="button"
          className="chat-status__action is-quiet"
          onClick={() => useChat.getState().discard(message.id)}
        >
          {t.deleteMessage}
        </button>
      </div>
    );
  }

  if (status === 'sending') {
    return (
      <div className="chat-status t-footnote">
        <Spinner size={12} />
        <span>{t.statusSending}</span>
      </div>
    );
  }

  const media = body.kind === 'photo' || body.kind === 'voice';
  // Media waits for a good link; text only waits while there is no link at all.
  const held = media ? link !== 'online' : link === 'offline';
  let label = t.statusSending;
  if (held) {
    if (!media) label = t.statusQueued;
    else if (body.kind === 'photo' && savedHow) label = t.statusSavedThenSend(t.saved[savedHow]);
    else label = t.statusQueuedMedia;
  }
  return (
    <div className={cx('chat-status t-footnote', held && 'is-held')}>
      {held ? <Clock size={12} strokeWidth={2.4} aria-hidden="true" /> : <Spinner size={12} />}
      <span>{label}</span>
    </div>
  );
}

// ─────────────────────────────── photo ───────────────────────────────

function isLocalUrl(url: string): boolean {
  return url.startsWith('blob:') || url.startsWith('data:');
}

function PhotoBubble({
  message,
  body,
  link,
  t,
  onOpen,
}: {
  message: Message;
  body: PhotoBody;
  link: LinkStatus;
  t: ChatStrings;
  onOpen(message: Message): void;
}) {
  // The offline cache keeps only the thumbnail in place of the URL.
  const hasFull = body.url !== '' && body.url !== body.thumb;
  const local = isLocalUrl(body.url);
  // A remote photo is real data: on a weak link it loads when asked for, not by itself.
  const [wanted, setWanted] = useState(local || link === 'online');
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (link === 'online' || local) setWanted(true);
  }, [link, local]);

  useEffect(() => {
    setLoaded(false);
    setBroken(false);
  }, [body.url]);

  const box = fitWithin(body.w, body.h, PHOTO_BOX);
  const pending = message.status === 'queued' || message.status === 'sending';
  const showFull = hasFull && wanted && !broken;
  const canOpen = showFull && loaded;

  let hint: string | null = null;
  if (!hasFull || broken) hint = t.photoUnavailable;
  else if (!wanted) hint = t.photoTapToLoad;

  return (
    <button
      type="button"
      className="chat-photo"
      style={{ width: box.w, aspectRatio: `${box.w} / ${box.h}` }}
      aria-label={canOpen ? t.photoOpen : (hint ?? t.photo)}
      onClick={() => {
        if (canOpen) onOpen(message);
        else if (hasFull && (!wanted || broken)) {
          haptic('light');
          setBroken(false);
          setWanted(true);
        }
      }}
    >
      {body.thumb ? <img className="chat-photo__thumb" src={body.thumb} alt="" draggable={false} /> : null}
      {showFull ? (
        <img
          className={cx('chat-photo__full', loaded && 'is-loaded')}
          src={body.url}
          alt=""
          draggable={false}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
        />
      ) : null}
      {showFull && !loaded ? (
        <span className="chat-photo__center">
          <Spinner size={22} />
        </span>
      ) : null}
      {hint ? (
        <span className="chat-photo__center">
          <span className="chat-photo__hint glass t-footnote">
            {!hasFull || broken ? (
              <CloudOff size={14} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Download size={14} strokeWidth={2.2} aria-hidden="true" />
            )}
            {hint}
          </span>
        </span>
      ) : null}
      {pending ? (
        <span className="chat-photo__badge glass" aria-hidden="true">
          {message.status === 'sending' ? <Spinner size={12} /> : <Clock size={12} strokeWidth={2.6} />}
        </span>
      ) : null}
    </button>
  );
}

// ─────────────────────────────── voice ───────────────────────────────

function VoiceBubble({ message, body, mine, t }: { message: Message; body: VoiceBody; mine: boolean; t: ChatStrings }) {
  const active = useVoice((s) => s.id === message.id);
  const playing = useVoice((s) => s.id === message.id && s.playing);
  const progress = useVoice((s) => (s.id === message.id ? s.progress : 0));
  const peaks = useMemo(() => sanitisePeaks(body.waveform), [body.waveform]);
  // Trimmed from the offline cache: the audio comes back with the next sync.
  const available = body.url !== '';
  const shown = active ? Math.max(0, body.durationMs * (1 - progress)) : body.durationMs;

  return (
    <div className={cx('chat-bubble chat-voice', mine ? 'is-mine' : 'is-theirs', !available && 'is-unavailable')}>
      <button
        type="button"
        className="chat-voice__play"
        aria-label={playing ? t.voicePause : t.voicePlay}
        disabled={!available}
        onClick={() => {
          haptic('light');
          toggleVoice(message.id, body.url, body.durationMs);
        }}
      >
        {playing ? (
          <Pause size={16} strokeWidth={0} fill="currentColor" />
        ) : (
          <Play size={16} strokeWidth={0} fill="currentColor" />
        )}
      </button>
      <div className="chat-voice__body">
        <div className="chat-voice__wave" aria-hidden="true">
          {peaks.map((peak, i) => (
            <span
              key={i}
              className={cx('chat-voice__bar', active && (i + 0.5) / peaks.length <= progress && 'is-played')}
              style={{ height: `${Math.max(14, Math.round(peak * 100))}%` }}
            />
          ))}
        </div>
        <span className="chat-voice__time t-num">{available ? formatDuration(shown) : t.voiceUnavailable}</span>
      </div>
    </div>
  );
}

// ──────────────────────────────── pin ────────────────────────────────

/** Small deterministic PRNG, so a place always draws the same streets. */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const MAP_W = 248;
const MAP_H = 108;

/** A few "streets" crossing the card: not a real map, but a consistent picture of one place. */
function streets(lat: number, lng: number): { wide: string[]; narrow: string[] } {
  const rand = mulberry(Math.round(lat * 1e5) * 31 + Math.round(lng * 1e5));
  const tilt = (rand() - 0.5) * 0.9;
  const line = (offset: number, across: boolean): string => {
    const cx = MAP_W / 2;
    const cy = MAP_H / 2;
    const angle = tilt + (across ? Math.PI / 2 : 0);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    // Shift the line sideways, then run it well past both edges.
    const ox = cx - dy * offset;
    const oy = cy + dx * offset;
    return `M${(ox - dx * 320).toFixed(1)} ${(oy - dy * 320).toFixed(1)}L${(ox + dx * 320).toFixed(1)} ${(oy + dy * 320).toFixed(1)}`;
  };
  const wide = [line((rand() - 0.5) * 30, false), line(30 + rand() * 50, true)];
  const narrow = [
    line(-34 - rand() * 14, false),
    line(36 + rand() * 14, false),
    line(-40 - rand() * 50, true),
    line(-110 - rand() * 30, true),
    line(110 + rand() * 30, true),
  ];
  return { wide, narrow };
}

function PinBubble({ body, t, lang }: { body: PinBody; t: ChatStrings; lang: Lang }) {
  // Hackstage stages and gates move when the venue is anchored to the phone.
  useVenuesRevision();
  const myFix = useFriends((s) => s.myFix);
  const venue = venueById(body.venueId);
  const stage = body.poiId ? stageById(body.poiId) : undefined;
  const gate = !stage && body.poiId ? gateById(body.poiId, body.venueId) : undefined;
  const color = stage?.color ?? gate?.color ?? 'var(--ember)';
  const position: LngLat = stage?.position ?? gate?.position ?? [body.lng, body.lat];
  const roads = useMemo(() => streets(body.lat, body.lng), [body.lat, body.lng]);

  const metres = myFix ? haversine([myFix.lng, myFix.lat], position) : null;
  const kind = stage ? t.stage : gate ? t.gate : t.droppedPin;
  const where = [kind, venue?.name].filter(Boolean).join(' · ');

  const go = (): void => {
    const map = useMap.getState();
    // Switching venue clears the route, so it has to come first.
    if (venue) map.setVenue(venue.id);
    map.routeTo(
      stage
        ? { kind: 'stage', id: stage.id }
        : gate
          ? { kind: 'gate', id: gate.id }
          : { kind: 'pin', lat: body.lat, lng: body.lng, label: body.label },
    );
    const ui = useUi.getState();
    ui.setTab('map');
    ui.close();
  };

  return (
    <div className="chat-pin r-20">
      <div className="chat-pin__map" aria-hidden="true">
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="xMidYMid slice">
          {roads.narrow.map((d) => (
            <path key={d} d={d} className="chat-pin__road is-narrow" />
          ))}
          {roads.wide.map((d) => (
            <path key={d} d={d} className="chat-pin__road" />
          ))}
          <circle cx={MAP_W / 2} cy={MAP_H / 2} r="38" fill={color} opacity="0.16" />
          <circle cx={MAP_W / 2} cy={MAP_H / 2} r="22" fill={color} opacity="0.2" />
        </svg>
        <span className="chat-pin__marker" style={{ background: color }}>
          <MapPin size={18} strokeWidth={2.4} />
        </span>
      </div>
      <div className="chat-pin__info">
        <span className="t-headline truncate">{body.label}</span>
        <span className="t-footnote t-2 truncate">{where}</span>
        {metres !== null && metres <= WALKABLE_M ? (
          <span className="t-footnote t-2 t-num truncate">
            {t.pinAway(formatDistance(metres, lang), walkMinutes(metres))}
          </span>
        ) : null}
      </div>
      <div className="chat-pin__action">
        <Button size="sm" variant="secondary" block icon={<Navigation size={15} strokeWidth={2.4} />} onClick={go}>
          {t.takeMeThere}
        </Button>
      </div>
    </div>
  );
}

// ─────────────────────────────── group ───────────────────────────────

export interface MessageGroupProps {
  group: GroupItem;
  /** Group conversations show who is talking. */
  showSender: boolean;
  profile: Profile | undefined;
  link: LinkStatus;
  lang: Lang;
  t: ChatStrings;
  /** Messages that arrived while the screen was open spring in; the rest are just there. */
  fresh: ReadonlySet<string>;
  onOpenPhoto(message: Message): void;
}

export function MessageGroup({ group, showSender, profile, link, lang, t, fresh, onOpenPhoto }: MessageGroupProps) {
  const { mine, messages } = group;
  const name = profile?.name ?? group.senderId;
  const last = messages[messages.length - 1];
  const withSender = showSender && !mine;

  return (
    <div className={cx('chat-group', mine ? 'is-mine' : 'is-theirs')}>
      {withSender ? (
        <span className="chat-group__avatar">
          <Avatar name={name} photo={profile?.photo} hue={profile?.hue} size={28} />
        </span>
      ) : null}
      <div className="chat-group__col">
        {withSender ? <span className="chat-group__name t-footnote truncate">{firstName(name) || name}</span> : null}
        {messages.map((message, i) => {
          const { body } = message;
          const edge = i === messages.length - 1 ? 'is-last' : '';
          return (
            <motion.div
              key={message.id}
              className={cx('chat-msg', edge)}
              style={{ transformOrigin: mine ? '100% 100%' : '0% 100%' }}
              initial={fresh.has(message.id) ? { opacity: 0, scale: 0.86, y: 16 } : false}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={spring}
            >
              {body.kind === 'text' ? (
                <div className={cx('chat-bubble chat-bubble--text selectable t-body', mine ? 'is-mine' : 'is-theirs')}>
                  {body.text}
                </div>
              ) : body.kind === 'photo' ? (
                <PhotoBubble message={message} body={body} link={link} t={t} onOpen={onOpenPhoto} />
              ) : body.kind === 'voice' ? (
                <VoiceBubble message={message} body={body} mine={mine} t={t} />
              ) : (
                <PinBubble body={body} t={t} lang={lang} />
              )}
              {mine && message.status !== 'sent' ? <StatusLine message={message} link={link} t={t} /> : null}
            </motion.div>
          );
        })}
        <span className="chat-group__meta t-num">
          {clockTime(group.ts, lang)}
          {mine && last.status === 'sent' ? (
            <Check size={12} strokeWidth={3} aria-label={t.statusSent} className="chat-group__tick" />
          ) : null}
        </span>
      </div>
    </div>
  );
}
