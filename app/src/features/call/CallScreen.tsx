/**
 * The call screen (overlay `call`). It only draws: the call itself lives in
 * `useCall`, the LiveKit room in `CallHost`, so hiding this screen (back, or
 * the chevron) keeps the call going behind the map.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { animate, motion, useMotionValue } from 'motion/react';
import type { PanInfo } from 'motion/react';
import {
  ChevronDown,
  CircleAlert,
  Info,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  SignalLow,
  SwitchCamera,
  Video,
  VideoOff,
  WifiOff,
} from 'lucide-react';
import type { LocalVideoTrack } from 'livekit-client';
import { isBotId } from '@/lib/backend';
import { useStrings } from '@/lib/i18n';
import { VideoTile, userIdOf } from '@/lib/rtc';
import type { LiveRoom } from '@/lib/rtc';
import { closeCallScreen, useCall } from '@/state/call';
import type { ActiveCall } from '@/state/call';
import { useLink } from '@/state/link';
import {
  Avatar,
  Button,
  Chip,
  EmptyState,
  IconButton,
  Screen,
  formatBytes,
  spring,
  useViewportHeight,
  useViewportWidth,
} from '@/ui';
import { useCallSession } from './session';
import { strings } from './strings';
import type { CallStrings } from './strings';
import { estimateMediaBytes, formatDuration, talkTimeMs } from './summary';
import { useNow, usePeer } from './usePeer';
import './call.css';

type Corner = 'tl' | 'tr' | 'bl' | 'br';

/** My own camera: a small tile that can be thrown into any corner. */
function LocalPip({ track, mirror, paused, label }: { track: LocalVideoTrack; mirror: boolean; paused: boolean; label: string }) {
  const boundsRef = useRef<HTMLDivElement>(null);
  const pipRef = useRef<HTMLDivElement>(null);
  const corner = useRef<Corner>('tr');
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const width = useViewportWidth();
  const height = useViewportHeight();

  const settle = useCallback(
    (animated: boolean) => {
      const bounds = boundsRef.current;
      const pip = pipRef.current;
      if (!bounds || !pip) return;
      const tx = corner.current.endsWith('r') ? Math.max(0, bounds.clientWidth - pip.offsetWidth) : 0;
      const ty = corner.current.startsWith('b') ? Math.max(0, bounds.clientHeight - pip.offsetHeight) : 0;
      if (animated) {
        animate(x, tx, spring);
        animate(y, ty, spring);
      } else {
        x.set(tx);
        y.set(ty);
      }
    },
    [x, y],
  );

  // Re-seat in its corner on mount, rotation and keyboard resizes.
  useLayoutEffect(() => {
    settle(false);
  }, [settle, width, height]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const bounds = boundsRef.current;
    const pip = pipRef.current;
    if (!bounds || !pip) return;
    // A flick carries the tile on to the corner it was heading for.
    const cx = x.get() + pip.offsetWidth / 2 + info.velocity.x * 0.15;
    const cy = y.get() + pip.offsetHeight / 2 + info.velocity.y * 0.15;
    corner.current = `${cy > bounds.clientHeight / 2 ? 'b' : 't'}${cx > bounds.clientWidth / 2 ? 'r' : 'l'}` as Corner;
    settle(true);
  };

  return (
    <div ref={boundsRef} className="nb-call__pip-bounds">
      <motion.div
        ref={pipRef}
        className="nb-call__pip r-20"
        style={{ x, y }}
        drag
        dragConstraints={boundsRef}
        dragElastic={0.12}
        dragMomentum={false}
        whileDrag={{ scale: 1.04 }}
        onDragEnd={onDragEnd}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={spring}
        role="img"
        aria-label={label}
      >
        <VideoTile track={track} mirror={mirror} />
        {paused ? (
          <span className="nb-call__pip-badge" aria-hidden="true">
            <VideoOff size={22} />
          </span>
        ) : null}
      </motion.div>
    </div>
  );
}

function Notice({
  icon,
  tone,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  tone?: 'warn' | 'error';
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="nb-call__notice glass r-20" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="nb-call__notice-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="nb-call__notice-text">
        <span className="t-footnote" style={{ fontWeight: 600 }}>
          {title}
        </span>
        {body ? <span className="t-footnote t-2">{body}</span> : null}
      </span>
      {action}
    </div>
  );
}

function mediaErrorText(t: CallStrings, code: NonNullable<LiveRoom['mediaError']>): string {
  if (code === 'permission') return t.mediaPermission;
  if (code === 'no_device') return t.mediaNoDevice;
  return t.mediaUnknown;
}

function CallView({ call }: { call: ActiveCall }) {
  const t = useStrings(strings);
  const peer = usePeer(call.peerId, t.unknownCaller);
  const live = useCallSession((s) => s.live);
  const hold = useCallSession((s) => s.videoHold);
  const resumeVideo = useCallSession((s) => s.resumeVideo);
  const peerGone = useCallSession((s) => s.peerGone);
  const seconds = useCallSession((s) => (s.secondsFor === call.callId ? s.seconds : null));
  const link = useLink((s) => s.status);
  const now = useNow(call.phase === 'live');
  const [pending, setPending] = useState<'mic' | 'cam' | 'flip' | null>(null);

  const ended = call.phase === 'ended';
  const ringing = call.phase === 'ringing';
  const answered = call.phase === 'connecting' || call.phase === 'live';
  const incoming = ringing && call.direction === 'in';

  const remote = live.remote.find((p) => userIdOf(p.identity) === call.peerId) ?? live.remote[0];
  const signallingOnly = answered && live.state === 'not_configured';
  const mediaUp = answered && (live.state === 'connected' || live.state === 'reconnecting');
  const camOn = mediaUp && live.local.camEnabled;
  const micOn = mediaUp && live.local.micEnabled;
  const remoteTrack = answered ? remote?.videoTrack : undefined;
  const localTrack = answered ? live.local.videoTrack : undefined;
  // An audio call becomes a video call the moment either side turns a camera on.
  const videoLayout =
    answered && !signallingOnly && (call.media === 'video' || camOn || Boolean(remote?.hasVideo));
  const showHold = answered && hold !== null && (videoLayout || hold === 'quality');
  const weak = link === 'weak' || hold === 'quality';

  const act = async (what: 'mic' | 'cam' | 'flip', run: () => Promise<void>) => {
    if (pending) return;
    setPending(what);
    try {
      await run();
    } finally {
      setPending(null);
    }
  };

  const toggleCam = () => {
    // The camera was switched off for us on a poor connection: this tap is the override.
    if (hold === 'quality' && !camOn) resumeVideo();
    else void act('cam', () => live.setCam(!camOn));
  };

  // ── what the status line says ──
  const timer = formatDuration(talkTimeMs(call, now));
  let status: string;
  let isTimer = false;
  if (ended) status = t.ended[call.endReason ?? 'hangup'];
  else if (ringing) status = incoming ? (call.media === 'video' ? t.incomingVideo : t.incomingAudio) : t.calling;
  else if (link === 'offline') status = t.offline;
  else if (call.phase === 'connecting') status = t.connecting;
  else if (live.state === 'reconnecting') status = t.reconnecting;
  else if (peerGone) status = t.peerGone(peer.name);
  else if (live.state === 'connected' && !remote && !isBotId(call.peerId)) status = t.waitingPeer(peer.name);
  else {
    status = timer;
    isTimer = true;
  }

  // ── end-of-call summary: talk time, and what it cost ──
  let summary: string | null = null;
  if (ended && call.liveAt !== undefined) {
    const media = seconds && seconds.audio > 0 ? estimateMediaBytes(seconds) : 0;
    const data =
      media > 0
        ? t.dataEstimate(formatBytes(media + call.signalBytes))
        : t.dataSignalling(formatBytes(call.signalBytes));
    summary = `${timer} · ${data}`;
  }

  // In the video layout the name and timer move to the top pill; the centre
  // only explains why there is no picture.
  let centerNote: string | null = null;
  if (videoLayout && !remoteTrack) {
    if (hold !== null && remote?.hasVideo) centerNote = t.videoPaused;
    else if (remote && !remote.hasVideo) centerNote = t.peerCameraOff(peer.name);
  }

  const onBack = () => {
    if (ended) useCall.getState().dismiss();
    else closeCallScreen();
  };

  const stageStyle = { '--call-hue': String(Math.round(peer.hue) % 360) } as CSSProperties;

  return (
    <Screen
      immersive
      scroll={false}
      padded={false}
      variant="cover"
      hideBack
      onBack={onBack}
      ariaLabel={t.screenLabel(peer.name)}
      className="nb-call"
    >
      <div className="nb-call__stage" style={stageStyle} data-video={Boolean(remoteTrack)}>
        <div className="nb-call__glow" aria-hidden="true" />
        {videoLayout ? <VideoTile className="nb-call__remote" track={remoteTrack} /> : null}

        <div className="nb-call__who" data-hidden={Boolean(remoteTrack)} aria-hidden={remoteTrack ? true : undefined}>
          <div className="nb-call__avatar" data-speaking={answered && Boolean(remote?.speaking)}>
            {ringing ? (
              <>
                <span className="nb-call__pulse" aria-hidden="true" />
                <span className="nb-call__pulse" aria-hidden="true" />
              </>
            ) : null}
            <Avatar name={peer.name} photo={peer.photo} hue={peer.hue} size={videoLayout ? 104 : 136} ring />
          </div>
          {videoLayout ? (
            centerNote ? <p className="t-callout t-2">{centerNote}</p> : null
          ) : (
            <>
              <h1 className="t-title truncate">{peer.name}</h1>
              <p className={isTimer ? 'nb-call__timer t-num' : 't-callout t-2'} role="status">
                {status}
              </p>
              {summary ? <p className="t-footnote t-3 t-num">{summary}</p> : null}
            </>
          )}
        </div>

        <div className="nb-call__top">
          <IconButton label={ended ? t.done : t.hide} variant="glass" onClick={onBack}>
            <ChevronDown size={24} strokeWidth={2.4} />
          </IconButton>
          {videoLayout ? (
            <div className="nb-call__title glass">
              <span className="t-headline truncate">{peer.name}</span>
              <span className="t-footnote t-2 t-num truncate" role="status">
                {status}
              </span>
            </div>
          ) : (
            <span />
          )}
          <div className="nb-call__top-end">
            {answered && link === 'offline' ? (
              <Chip glass size="sm" tone="live" icon={<WifiOff size={14} />}>
                {t.noSignal}
              </Chip>
            ) : answered && weak ? (
              <Chip glass size="sm" tone="warn" icon={<SignalLow size={14} />}>
                {t.weakSignal}
              </Chip>
            ) : null}
          </div>
        </div>

        {localTrack && videoLayout ? (
          <LocalPip
            track={localTrack}
            mirror={live.local.facing === 'user'}
            paused={hold === 'link'}
            label={t.you}
          />
        ) : null}

        <div className="nb-call__dock">
          {signallingOnly ? (
            <Notice icon={<Info size={18} />} title={t.signallingOnly} body={t.signallingOnlyHint} />
          ) : null}
          {answered && live.state === 'error' ? (
            <Notice
              tone="error"
              icon={<CircleAlert size={18} />}
              title={live.errorCode === 'taken' ? t.rtcTaken : t.rtcError}
              action={
                live.errorCode === 'taken' ? undefined : (
                  <Button size="sm" variant="secondary" onClick={live.retry}>
                    {t.retry}
                  </Button>
                )
              }
            />
          ) : null}
          {mediaUp && live.mediaError ? (
            <Notice tone="error" icon={<MicOff size={18} />} title={mediaErrorText(t, live.mediaError)} />
          ) : null}
          {showHold ? (
            <Notice
              tone="warn"
              icon={<SignalLow size={18} />}
              title={t.videoPaused}
              body={t.videoPausedHint}
              action={
                <Button size="sm" variant="secondary" onClick={resumeVideo}>
                  {t.videoAnyway}
                </Button>
              }
            />
          ) : null}
          {mediaUp && remote && remote.micMuted && !peerGone ? (
            <Chip glass size="sm" icon={<MicOff size={14} />}>
              {t.peerMuted(peer.name)}
            </Chip>
          ) : null}

          {ended ? (
            <Button variant="secondary" onClick={() => useCall.getState().dismiss()}>
              {t.done}
            </Button>
          ) : incoming ? (
            <div className="nb-call__answer">
              <div className="nb-call__answer-item">
                <IconButton label={t.decline} variant="destructive" size={64} onClick={() => useCall.getState().decline()}>
                  <PhoneOff size={28} />
                </IconButton>
                <span className="t-footnote" aria-hidden="true">
                  {t.decline}
                </span>
              </div>
              <div className="nb-call__answer-item">
                <IconButton
                  label={t.accept}
                  variant="filled"
                  size={64}
                  className="nb-call__accept"
                  onClick={() => useCall.getState().accept()}
                >
                  {call.media === 'video' ? <Video size={28} /> : <Phone size={28} />}
                </IconButton>
                <span className="t-footnote" aria-hidden="true">
                  {t.accept}
                </span>
              </div>
            </div>
          ) : (
            <div className="nb-call__controls glass">
              {answered ? (
                <>
                  <IconButton
                    label={micOn ? t.mute : t.unmute}
                    variant="filled"
                    size={56}
                    active={mediaUp && !micOn}
                    busy={pending === 'mic'}
                    disabled={!mediaUp}
                    onClick={() => void act('mic', () => live.setMic(!micOn))}
                  >
                    {micOn || !mediaUp ? <Mic size={24} /> : <MicOff size={24} />}
                  </IconButton>
                  <IconButton
                    label={camOn ? t.cameraOff : t.cameraOn}
                    variant="filled"
                    size={56}
                    active={mediaUp && call.media === 'video' && !camOn}
                    busy={pending === 'cam'}
                    disabled={!mediaUp}
                    onClick={toggleCam}
                  >
                    {camOn || !mediaUp || call.media !== 'video' ? <Video size={24} /> : <VideoOff size={24} />}
                  </IconButton>
                  {camOn ? (
                    <IconButton
                      label={t.flip}
                      variant="filled"
                      size={56}
                      busy={pending === 'flip'}
                      onClick={() => void act('flip', () => live.flip())}
                    >
                      <SwitchCamera size={24} />
                    </IconButton>
                  ) : null}
                </>
              ) : null}
              <IconButton
                label={ringing ? t.cancel : t.end}
                variant="destructive"
                size={answered ? 56 : 64}
                onClick={() => useCall.getState().hangup()}
              >
                <PhoneOff size={answered ? 24 : 28} />
              </IconButton>
            </div>
          )}
        </div>
      </div>
    </Screen>
  );
}

export function CallScreen() {
  const t = useStrings(strings);
  const current = useCall((s) => s.call);
  // The store drops the call in the same tick it closes this overlay; keep the
  // last one so the closing animation still has something to draw.
  const [shown, setShown] = useState(current);
  if (current && current !== shown) setShown(current);
  const call = current ?? shown;

  if (!call) {
    return (
      <Screen variant="cover" title={t.noCall} largeTitle={false}>
        <EmptyState icon={<PhoneOff />} title={t.noCall} />
      </Screen>
    );
  }
  return <CallView call={call} />;
}
