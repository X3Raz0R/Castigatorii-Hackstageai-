import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CircleAlert, MapPinOff, Navigation, Play, Send, Square, UserPlus, Users } from 'lucide-react';
import type { Conversation, Stage } from '@shared/contracts';
import { artistById, nowPlaying, scheduleFor, stageById, upNext, useVenuesRevision, venueById } from '@/data';
import { useStrings } from '@/lib/i18n';
import { useChat } from '@/state/chat';
import { useFriends } from '@/state/friends';
import { useMap } from '@/state/map';
import { usePlayer } from '@/state/player';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import {
  Avatar,
  Button,
  Chip,
  EmptyState,
  IconButton,
  ListRow,
  Section,
  Sheet,
  Spinner,
  haptic,
  spring,
} from '@/ui';
import { ArtistTile } from './ArtistTile';
import { PovViewer } from './PovViewer';
import { formatClock, formatCountdown, isOnNow, upcoming } from './schedule';
import { strings } from './strings';
import { useNow } from './useNow';
import './stage.css';

const ARC_R = 23;
const ARC_C = 2 * Math.PI * ARC_R;

/** Overlay `stage`: multi-camera hero, now / next, programme, route and share. */
export function StageSheet({ stageId }: { stageId: string }) {
  const t = useStrings(strings);
  useVenuesRevision();
  const stage = stageById(stageId);

  if (!stage) {
    return (
      <Sheet ariaLabel={t.unknownStage}>
        <EmptyState icon={<MapPinOff />} title={t.unknownStage} body={t.unknownStageBody} />
      </Sheet>
    );
  }
  return <StageSheetBody stage={stage} />;
}

function StageSheetBody({ stage }: { stage: Stage }) {
  const t = useStrings(strings);
  const lang = useSession((s) => s.lang);
  const now = useNow(1000);
  const snippetPlaying = usePlayer((s) => s.stageId !== null);
  const [sharing, setSharing] = useState(false);
  // Another overlay (a call, a friend sheet) sits on top: the stage live view goes quiet and idle.
  const covered = useUi((s) => s.overlays[s.overlays.length - 1]?.kind !== 'stage');

  const on = nowPlaying(stage.id, now);
  const next = upNext(stage.id, now);
  const programme = useMemo(() => upcoming(scheduleFor(stage.id), now), [stage.id, now]);
  const venue = venueById(stage.venueId);

  const takeMeThere = (): void => {
    haptic('light');
    usePlayer.getState().stop();
    useMap.getState().routeTo({ kind: 'stage', id: stage.id });
    useUi.getState().setTab('map');
    useUi.getState().close();
  };

  return (
    <Sheet
      title={
        <span className="truncate">
          <span className="st-dot" aria-hidden="true" />
          {stage.name}
        </span>
      }
      subtitle={venue?.name}
      detents={['auto']}
    >
      <div className="st-sheet" style={{ '--st-color': stage.color } as CSSProperties}>
        <PovViewer stage={stage} snippetPlaying={snippetPlaying} covered={covered} />

        {on ? (
          <Section title={t.nowLabel}>
            <ListRow
              className="st-row-now"
              leading={<ArtistTile artist={on.artist} size={44} />}
              title={on.artist.name}
              subtitle={t.snippetMeta(on.artist.snippet.title)}
              trailing={<SnippetButton stageId={stage.id} artistId={on.artist.id} artistName={on.artist.name} />}
            />
            <ListRow
              title={on.artist.genre}
              value={<span className="t-num">{t.until(formatClock(on.slot.end, lang))}</span>}
            />
          </Section>
        ) : null}

        {next ? (
          <Section title={t.nextLabel}>
            <ListRow
              leading={<ArtistTile artist={next.artist} size={44} />}
              title={next.artist.name}
              subtitle={`${formatClock(next.slot.start, lang)} · ${next.artist.genre}`}
              trailing={
                <span className="st-count">
                  <span className="st-count__label">{t.startsIn}</span>
                  <span className="st-count__value t-num">{formatCountdown(Date.parse(next.slot.start) - now)}</span>
                </span>
              }
            />
          </Section>
        ) : null}

        <div className="st-actions">
          <Button variant="primary" block icon={<Navigation size={18} />} onClick={takeMeThere}>
            {t.takeMeThere}
          </Button>
          <IconButton
            label={t.share}
            variant="filled"
            size={44}
            active={sharing}
            aria-expanded={sharing}
            onClick={() => {
              haptic('selection');
              setSharing((v) => !v);
            }}
          >
            <Send size={20} />
          </IconButton>
        </div>

        <AnimatePresence initial={false}>
          {sharing ? <SharePicker key="share" stage={stage} onDone={() => setSharing(false)} /> : null}
        </AnimatePresence>

        <Section title={t.programme} footer={t.programmeNote}>
          {programme.length === 0 ? (
            <EmptyState compact title={t.noProgramme} />
          ) : (
            programme.map((slot) => {
              const a = artistById(slot.artistId);
              const live = isOnNow(slot, now);
              return (
                <ListRow
                  key={slot.id}
                  className={live ? 'st-row-now' : undefined}
                  leading={<span className="st-time t-num">{formatClock(slot.start, lang)}</span>}
                  title={a?.name ?? slot.artistId}
                  subtitle={a?.genre}
                  trailing={
                    live ? (
                      <Chip tone="live" dot pulse size="sm">
                        {t.nowChip}
                      </Chip>
                    ) : undefined
                  }
                />
              );
            })
          )}
        </Section>
      </div>
    </Sheet>
  );
}

interface SnippetButtonProps {
  stageId: string;
  artistId: string;
  artistName: string;
}

/** Play/stop for the 15 s preview with a progress ring in the stage colour. */
function SnippetButton({ stageId, artistId, artistName }: SnippetButtonProps) {
  const t = useStrings(strings);
  const playing = usePlayer((s) => s.stageId === stageId && s.artistId === artistId);
  const progress = usePlayer((s) => (s.stageId === stageId && s.artistId === artistId ? s.progress : 0));

  return (
    <span className="st-play">
      <IconButton
        label={playing ? t.stopSnippet : t.playSnippet(artistName)}
        variant="filled"
        size={44}
        active={playing}
        onClick={() => {
          haptic('light');
          // Runs inside the tap so the WebView's autoplay rules allow sound.
          if (playing) usePlayer.getState().stop();
          else usePlayer.getState().play(stageId, artistId);
        }}
      >
        {playing ? <Square size={14} fill="currentColor" strokeWidth={0} /> : <Play size={18} fill="currentColor" strokeWidth={0} />}
      </IconButton>
      {playing ? (
        <svg className="st-play__arc" viewBox="0 0 50 50" aria-hidden="true">
          <circle cx="25" cy="25" r={ARC_R} strokeDasharray={ARC_C} strokeDashoffset={ARC_C * (1 - progress)} />
        </svg>
      ) : null}
    </span>
  );
}

// ───────────────────────────── share picker ─────────────────────────────

interface ShareTarget {
  key: string;
  name: string;
  photo: string;
  hue: number;
  group: boolean;
  convId?: string;
  friendId?: string;
}

function lastActivity(c: Conversation): number {
  return c.lastMessage?.sentAt ?? c.createdAt;
}

/** Conversations first (most recent on the left), then friends I have not talked to yet. */
function useShareTargets(): ShareTarget[] {
  const conversations = useChat((s) => s.conversations);
  const friends = useFriends((s) => s.friends);
  const meId = useSession((s) => s.me?.id);
  const t = useStrings(strings);

  return useMemo(() => {
    const byId = new Map(friends.map((f) => [f.profile.id, f.profile]));
    const out: ShareTarget[] = [];
    const dmWith = new Set<string>();
    for (const c of [...conversations].sort((a, b) => lastActivity(b) - lastActivity(a))) {
      if (c.kind === 'dm') {
        const other = c.memberIds.find((id) => id !== meId) ?? c.memberIds[0];
        if (!other) continue;
        dmWith.add(other);
        const p = byId.get(other);
        out.push({ key: c.id, convId: c.id, name: p?.name ?? other, photo: p?.photo ?? '', hue: p?.hue ?? 20, group: false });
      } else {
        out.push({ key: c.id, convId: c.id, name: c.name || t.group, photo: '', hue: 210, group: true });
      }
    }
    for (const f of friends) {
      if (f.status !== 'accepted' || dmWith.has(f.profile.id)) continue;
      out.push({ key: `f:${f.profile.id}`, friendId: f.profile.id, name: f.profile.name, photo: f.profile.photo, hue: f.profile.hue, group: false });
    }
    return out;
  }, [conversations, friends, meId, t.group]);
}

function SharePicker({ stage, onDone }: { stage: Stage; onDone: () => void }) {
  const t = useStrings(strings);
  const loading = useChat((s) => s.loading);
  const error = useChat((s) => s.error);
  const targets = useShareTargets();
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (useChat.getState().conversations.length === 0) void useChat.getState().load();
  }, []);

  const send = async (target: ShareTarget): Promise<void> => {
    if (busy) return;
    setBusy(target.key);
    try {
      let convId = target.convId;
      if (!convId && target.friendId) convId = (await useChat.getState().openDm(target.friendId)).id;
      if (!convId) throw new Error('no conversation');
      const [lng, lat] = stage.position;
      useChat.getState().send(convId, { kind: 'pin', lat, lng, label: stage.name, venueId: stage.venueId, poiId: stage.id });
      haptic('success');
      useUi.getState().toast(t.shareSent(target.name), 'ok');
      onDone();
    } catch {
      haptic('error');
      useUi.getState().toast(t.shareFailed, 'error');
    } finally {
      setBusy(null);
    }
  };

  let body;
  if (targets.length === 0 && loading) {
    body = <EmptyState compact busy title={t.shareLoading} />;
  } else if (targets.length === 0 && error) {
    body = (
      <EmptyState
        compact
        tone="error"
        icon={<CircleAlert />}
        title={t.shareFailed}
        action={
          <Button variant="secondary" size="sm" onClick={() => void useChat.getState().load()}>
            {t.camRetry}
          </Button>
        }
      />
    );
  } else if (targets.length === 0) {
    body = (
      <EmptyState
        compact
        icon={<Users />}
        title={t.shareEmpty}
        body={t.shareEmptyBody}
        action={
          <Button variant="secondary" size="sm" icon={<UserPlus size={16} />} onClick={() => useUi.getState().open({ kind: 'addFriend' })}>
            {t.shareAdd}
          </Button>
        }
      />
    );
  } else {
    body = (
      <div className="st-share__row" data-sheet-no-drag="">
        {targets.map((target) => (
          <button
            key={target.key}
            type="button"
            className="st-share__target"
            disabled={busy !== null && busy !== target.key}
            onClick={() => void send(target)}
          >
            <Avatar name={target.name} photo={target.photo} hue={target.hue} size={48} />
            {busy === target.key ? (
              <span className="st-share__busy">
                <Spinner size={20} />
              </span>
            ) : null}
            <span className="st-share__name truncate">{target.name}</span>
            {target.group ? <span className="st-share__sub">{t.group}</span> : null}
          </button>
        ))}
      </div>
    );
  }

  return (
    <motion.div
      className="st-share"
      // Opacity/transform only: animating height here would re-measure and
      // re-spring the auto-detent sheet on every frame.
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
      transition={spring}
    >
      <div className="st-share__inner">
        <div className="st-share__head">
          <span className="t-footnote">{t.shareTo}</span>
          <button type="button" className="st-share__cancel" onClick={onDone}>
            {t.shareCancel}
          </button>
        </div>
        {body}
      </div>
    </motion.div>
  );
}
