/**
 * Always mounted. Owns everything about a call that must outlive the call
 * screen: the signal subscription, the LiveKit room and its audio, ringtone
 * and vibration, the incoming-call banner and the "return to call" pill.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { getStrings, useStrings } from '@/lib/i18n';
import { vibrate } from '@/lib/platform';
import { RoomAudio, useLiveRoom } from '@/lib/rtc';
import { callScreenOpen, openCallScreen, useCall, wireCalls } from '@/state/call';
import type { ActiveCall } from '@/state/call';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { Avatar, IconButton, haptic, spring } from '@/ui';
import { IDLE_ROOM, useCallSession } from './session';
import type { VideoHold } from './session';
import { strings } from './strings';
import { NO_MEDIA, formatDuration, talkTimeMs } from './summary';
import { playCue, startTone } from './tones';
import { peerName, useNow, usePeer } from './usePeer';
import './call.css';

/** LiveKit must report a poor connection for this long before the camera is switched off. */
const QUALITY_PAUSE_MS = 2500;
/** …and a good one for this long before it comes back by itself. */
const QUALITY_RESUME_MS = 6000;
/** The other side vanished from the room without hanging up (dead battery, no signal). */
const PEER_GONE_MS = 12_000;

/** Joins the call's room while it is answered and keeps `useCallSession` in step. */
function CallMedia() {
  const call = useCall((s) => s.call);
  const myName = useSession((s) => s.me?.name);
  const callId = call?.callId ?? null;
  const phase = call?.phase;
  const active = phase === 'connecting' || phase === 'live';

  const live = useLiveRoom({
    room: active && call ? call.room : null,
    publish: { audio: true, video: call?.media === 'video' },
    enabled: active,
    name: myName,
  });
  const { setCam, loadVideo } = live;
  const connected = live.state === 'connected';

  // Signalling is done; the call is live once media is up — or straight away
  // when there is no LiveKit to wait for (the call then runs as signalling only).
  useEffect(() => {
    if (phase !== 'connecting') return;
    if (live.state === 'connected' || live.state === 'not_configured') useCall.getState().setPhase('live');
  }, [phase, live.state]);

  // ── weak signal: LiveKit's own measurement, on top of the link state the hook follows ──
  const [guard, setGuard] = useState<{ callId: string | null; held: boolean; override: boolean }>({
    callId: null,
    held: false,
    override: false,
  });
  // Keyed by call, so a new call starts with a clean slate without an effect.
  const held = guard.callId === callId && guard.held;
  const override = guard.callId === callId && guard.override;
  const quality = live.local.connectionQuality;
  const poor = connected && (quality === 'poor' || quality === 'lost');
  const camOn = live.local.camEnabled;

  useEffect(() => {
    if (!callId || !poor || !camOn || held || override) return;
    const timer = setTimeout(() => {
      setGuard({ callId, held: true, override: false });
      void setCam(false);
    }, QUALITY_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [callId, poor, camOn, held, override, setCam]);

  useEffect(() => {
    if (!callId || !held || poor || !connected) return;
    const timer = setTimeout(() => {
      setGuard({ callId, held: false, override: false });
      void setCam(true);
    }, QUALITY_RESUME_MS);
    return () => clearTimeout(timer);
  }, [callId, held, poor, connected, setCam]);

  const heldRef = useRef(held);
  useEffect(() => {
    heldRef.current = held;
  });
  const resumeVideo = useCallback(() => {
    if (!callId) return;
    // The camera was switched off by the guard (not by the user): bring it back.
    if (heldRef.current) void setCam(true);
    setGuard({ callId, held: false, override: true });
    loadVideo();
  }, [callId, setCam, loadVideo]);

  const videoHold: VideoHold = !active ? null : live.videoPaused ? 'link' : held ? 'quality' : null;

  // ── the other side dropped out of the room ──
  const peerHere = live.remote.length > 0;
  const [metIn, setMetIn] = useState<string | null>(null);
  useEffect(() => {
    if (callId && peerHere && metIn !== callId) setMetIn(callId);
  }, [callId, peerHere, metIn]);
  const peerGone = phase === 'live' && connected && !peerHere && metIn === callId;
  useEffect(() => {
    if (!peerGone) return;
    const timer = setTimeout(() => useCall.getState().hangup(), PEER_GONE_MS);
    return () => clearTimeout(timer);
  }, [peerGone]);

  // ── media seconds for the end-of-call summary ──
  const flowing = useRef({ up: false, down: false });
  useEffect(() => {
    flowing.current = {
      up: camOn && videoHold === null,
      down: live.remote.some((p) => p.videoTrack !== undefined),
    };
  });
  useEffect(() => {
    if (!callId) return;
    useCallSession.setState((s) => (s.secondsFor === callId ? s : { seconds: NO_MEDIA, secondsFor: callId }));
  }, [callId]);
  const counting = phase === 'live' && connected;
  useEffect(() => {
    if (!counting || !callId) return;
    const timer = setInterval(() => {
      useCallSession.setState((s) =>
        s.secondsFor !== callId
          ? s
          : {
              seconds: {
                audio: s.seconds.audio + 1,
                videoUp: s.seconds.videoUp + (flowing.current.up ? 1 : 0),
                videoDown: s.seconds.videoDown + (flowing.current.down ? 1 : 0),
              },
            },
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [counting, callId]);

  // The hook returns a fresh object on every render; mirror it for the call screen.
  useEffect(() => {
    useCallSession.setState({ live: active ? live : IDLE_ROOM, videoHold, resumeVideo, peerGone });
  });
  useEffect(
    () => () => useCallSession.setState({ live: IDLE_ROOM, videoHold: null, peerGone: false }),
    [],
  );

  return <RoomAudio peers={live.remote} />;
}

/** Ringtone + vibration, ringback, the connected/ended cues and the toasts for calls nobody is looking at. */
function CallSounds() {
  const tone = useCall((s) =>
    s.call?.phase === 'ringing' ? (s.call.direction === 'in' ? 'ringtone' : 'ringback') : null,
  );
  const callId = useCall((s) => s.call?.callId ?? null);

  useEffect(() => {
    if (!tone) return;
    return startTone(tone, tone === 'ringtone' ? () => vibrate(450) : undefined);
  }, [tone, callId]);

  useEffect(
    () =>
      useCall.subscribe((state, prev) => {
        const call = state.call;
        const before = prev.call;
        if (!call || call === before) return;

        if (call.phase === 'live' && before?.phase !== 'live') {
          playCue('connected');
          haptic('success');
          return;
        }
        if (call.phase !== 'ended' || !before || before.callId !== call.callId || before.phase === 'ended') {
          return;
        }

        const answered = before.phase !== 'ringing';
        if (answered || call.direction === 'out') playCue('ended');
        // With the call screen open the reason and the summary are shown there.
        if (callScreenOpen()) return;
        const t = getStrings(strings);
        const name = peerName(call.peerId, t.unknownCaller);
        const { toast } = useUi.getState();
        switch (call.endReason) {
          case 'missed':
            haptic('warning');
            toast(t.missedFrom(name), 'warn');
            return;
          case 'no_answer':
            toast(t.noAnswerFrom(name), 'info');
            return;
          case 'remote_declined':
            toast(t.declinedBy(name), 'info');
            return;
          case 'failed':
            toast(t.ended.failed, 'error');
            return;
          case 'hangup':
          case 'remote_hangup':
            toast(t.endedWith(name, formatDuration(talkTimeMs(call, Date.now()))), 'info');
            return;
          default:
            // 'declined' and 'cancelled' are my own taps; nothing to announce.
            return;
        }
      }),
    [],
  );

  return null;
}

function IncomingBanner({ call }: { call: ActiveCall }) {
  const t = useStrings(strings);
  const peer = usePeer(call.peerId, t.unknownCaller);
  const video = call.media === 'video';
  const kind = video ? t.incomingVideo : t.incomingAudio;
  const KindIcon = video ? Video : Phone;
  return (
    <motion.div
      className="nb-callbanner glass r-28"
      role="alertdialog"
      aria-label={`${kind}: ${peer.name}`}
      initial={{ y: -140, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -140, opacity: 0 }}
      transition={spring}
    >
      <button type="button" className="nb-callbanner__who" aria-label={t.openCall} onClick={openCallScreen}>
        <Avatar name={peer.name} photo={peer.photo} hue={peer.hue} size={48} ring />
        <span className="nb-callbanner__text">
          <span className="t-headline truncate">{peer.name}</span>
          <span className="nb-callbanner__kind t-footnote">
            <KindIcon size={14} strokeWidth={2.4} aria-hidden="true" />
            <span className="truncate">{kind}</span>
          </span>
        </span>
      </button>
      <div className="nb-callbanner__actions">
        <IconButton label={t.decline} variant="destructive" onClick={() => useCall.getState().decline()}>
          <PhoneOff size={20} strokeWidth={2.4} />
        </IconButton>
        <IconButton
          label={t.accept}
          variant="filled"
          className="nb-call__accept"
          onClick={() => useCall.getState().accept()}
        >
          <KindIcon size={20} strokeWidth={2.4} />
        </IconButton>
      </div>
    </motion.div>
  );
}

/** Shown while a call goes on behind another screen (the map, a chat). */
function ReturnPill({ call }: { call: ActiveCall }) {
  const t = useStrings(strings);
  const peer = usePeer(call.peerId, t.unknownCaller);
  const now = useNow(call.phase === 'live');
  const text =
    call.phase === 'live'
      ? formatDuration(talkTimeMs(call, now))
      : call.phase === 'ringing'
        ? t.calling
        : t.connecting;
  return (
    <motion.button
      type="button"
      className="nb-callpill glass"
      aria-label={t.returnToCall(peer.name)}
      initial={{ y: -64, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -64, opacity: 0 }}
      whileTap={{ scale: 0.95 }}
      transition={spring}
      onClick={() => {
        haptic('light');
        openCallScreen();
      }}
    >
      <span className="nb-callpill__dot" data-live={call.phase === 'live'} aria-hidden="true" />
      {call.media === 'video' ? (
        <Video size={15} strokeWidth={2.4} aria-hidden="true" />
      ) : (
        <Phone size={15} strokeWidth={2.4} aria-hidden="true" />
      )}
      <span className="t-footnote t-num">{text}</span>
    </motion.button>
  );
}

function CallChrome() {
  const call = useCall((s) => s.call);
  const screenOpen = useUi((s) => s.overlays.some((o) => o.kind === 'call'));
  if (typeof document === 'undefined') return null;

  const hidden = call !== null && call.phase !== 'ended' && !screenOpen;
  const incoming = hidden && call.direction === 'in' && call.phase === 'ringing';
  return createPortal(
    <div className="nb-callchrome">
      <AnimatePresence>
        {hidden && incoming ? <IncomingBanner key={`in:${call.callId}`} call={call} /> : null}
        {hidden && !incoming ? <ReturnPill key={`on:${call.callId}`} call={call} /> : null}
      </AnimatePresence>
    </div>,
    document.body,
  );
}

export function CallHost() {
  // Boot wires the signals too; the subscription is shared, this keeps it alive with the shell.
  useEffect(() => wireCalls(), []);
  return (
    <>
      <CallMedia />
      <CallSounds />
      <CallChrome />
    </>
  );
}
