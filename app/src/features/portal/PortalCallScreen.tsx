import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  Hand,
  Mic,
  MicOff,
  MonitorPlay,
  PhoneOff,
  RotateCw,
  ShieldAlert,
  SignalLow,
  SwitchCamera,
  Timer,
  Video,
  VideoOff,
  WifiOff,
} from 'lucide-react';
import { rooms } from '@shared/contracts';
import type { Gate } from '@shared/contracts';
import { gateById, useVenuesRevision } from '@/data';
import { useStrings } from '@/lib/i18n';
import { AudioSink, PUBLISH_VIDEO, VideoTile, liveViewState, pickPublisher, useLiveRoom } from '@/lib/rtc';
import { useLink } from '@/state/link';
import { useMap } from '@/state/map';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { Avatar, Button, EmptyState, IconButton, Screen, Sheet, Spinner } from '@/ui';
import { FarSideVisual } from './FarSideVisual';
import { callStatus, formatClock, onPortal } from './gateLogic';
import type { CallStatus } from './gateLogic';
import { PortalRing } from './PortalRing';
import { strings } from './strings';
import './portal.css';

/** Only the kiosk is "the Portal"; other callers publish into the same room as `user:*`. */
const PORTAL_PREFIX = 'portal:';
/** The notice rises once the screen has slid in, and is mounted after it so it stacks above. */
const NOTICE_DELAY_MS = 240;

export function PortalCallScreen({ gateId }: { gateId: string }) {
  const t = useStrings(strings);
  useVenuesRevision();
  const venueId = useMap((s) => s.venueId);
  const gate = gateById(gateId, venueId);

  if (!gate || !gate.callable) {
    return (
      <Screen title={t.callTitle} variant="cover" largeTitle={false}>
        <EmptyState
          icon={<VideoOff />}
          title={t.notCallableTitle}
          body={t.notCallableBody}
          action={
            <Button variant="secondary" onClick={() => useUi.getState().close()}>
              {t.close}
            </Button>
          }
        />
      </Screen>
    );
  }
  return <PortalCall gate={gate} />;
}

function PortalCall({ gate }: { gate: Gate }) {
  const t = useStrings(strings);
  const me = useSession((s) => s.me);
  const link = useLink((s) => s.status);

  // Nothing is captured or sent until the user has read the notice and agreed.
  const [agreed, setAgreed] = useState(false);
  const [noticeReady, setNoticeReady] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [flipping, setFlipping] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setNoticeReady(true), NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  const room = gate.povs.find((p) => p.kind === 'live' && p.room)?.room ?? rooms.portal(gate.id);
  // The backend mints the token for `identities.user(me.id)`; mic and camera
  // follow these two flags, so a reconnect keeps the user's choices.
  const live = useLiveRoom({
    room,
    publish: { audio: micOn, video: camOn },
    enabled: agreed,
    name: me?.name,
  });

  const portal = pickPublisher(live.remote, PORTAL_PREFIX);
  const view = liveViewState({
    room: live.state,
    videoPaused: live.videoPaused,
    publisher: portal && { hasVideo: portal.hasVideo, hasTrack: Boolean(portal.videoTrack) },
  });
  const status: CallStatus = callStatus(view, link, live.errorCode);
  const reached = onPortal(status);

  // Call timer: runs from the moment the Portal is first reached.
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!reached) return;
    setSince((prev) => prev ?? Date.now());
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [reached]);

  const leave = () => {
    live.disconnect();
    useUi.getState().close();
  };

  const flip = async () => {
    setFlipping(true);
    try {
      await live.flip();
    } finally {
      setFlipping(false);
    }
  };

  const retryMedia = () => {
    void live.setMic(micOn);
    void live.setCam(camOn);
  };

  const dead = status === 'not_configured' || status === 'taken' || status === 'failed';
  const connected = live.state === 'connected';
  const copy = t.status[status];
  const hint =
    status === 'live' ? t.status.live.hint(Math.round(PUBLISH_VIDEO.maxBitrate / 1000)) : t.status[status].hint;

  let stateIcon: ReactNode = null;
  if (agreed) {
    if (status === 'calling' || status === 'reconnecting') stateIcon = <Spinner size={28} />;
    else if (status === 'no_connection') stateIcon = <WifiOff size={26} />;
    else if (status === 'audio_only') stateIcon = <SignalLow size={26} />;
    else if (status !== 'live') stateIcon = <VideoOff size={26} />;
  }

  let action: ReactNode = null;
  if (status === 'audio_only') {
    action = (
      <Button variant="secondary" size="sm" onClick={live.loadVideo}>
        {t.loadVideo}
      </Button>
    );
  } else if (status === 'taken' || status === 'failed') {
    action = (
      <Button variant="secondary" size="sm" icon={<RotateCw size={16} />} onClick={live.retry}>
        {t.retry}
      </Button>
    );
  } else if (status === 'not_configured') {
    action = (
      <Button variant="secondary" size="sm" onClick={leave}>
        {t.backToGate}
      </Button>
    );
  }

  return (
    <Screen
      immersive
      scroll={false}
      padded={false}
      variant="cover"
      onBack={leave}
      ariaLabel={t.callTitle}
      center={
        <div className="pt-call__title">
          <span className="t-headline truncate">{gate.name}</span>
          <span className="t-footnote t-2 t-num">{since !== null ? formatClock(now - since) : t.callTitle}</span>
        </div>
      }
    >
      <div className="pt-call" style={{ '--gate': gate.color } as CSSProperties}>
        <div className="pt-call__stage">
          <div className="pt-stage">
            <div className="pt-pov is-large">
              <PortalRing color={gate.color}>
                <div className="pt-feed" role="img" aria-label={t.portalFeed}>
                  <VideoTile track={status === 'live' ? portal?.videoTrack : null}>
                    {/* The ring is never dark: its own light pattern idles until the feed arrives. */}
                    <FarSideVisual name={gate.name} color={gate.color} variant="pattern" paused={status === 'live'} />
                  </VideoTile>
                  {stateIcon ? (
                    <div className="pt-feed__dim">
                      <span className="pt-feed__icon glass">{stateIcon}</span>
                    </div>
                  ) : null}
                </div>
              </PortalRing>
            </div>
            <div className="pt-pov is-small">
              <PortalRing color="var(--me)" size="sm">
                <div role="img" aria-label={t.selfView} style={{ width: '100%', height: '100%' }}>
                  <VideoTile track={live.local.videoTrack} mirror={live.local.facing === 'user'}>
                    <div className="pt-self">
                      <Avatar name={me?.name ?? t.you} photo={me?.photo} hue={me?.hue} size="md" />
                    </div>
                  </VideoTile>
                </div>
              </PortalRing>
              <span className="pt-self__tag glass t-caption">{live.videoPaused && camOn ? t.youPaused : t.you}</span>
            </div>
          </div>
        </div>

        {/* The Portal's sound only: other callers in the room are not played back. */}
        {agreed ? <AudioSink track={portal?.audioTrack} /> : null}

        <div className="pt-call__status" role="status" aria-live="polite">
          {agreed ? (
            <>
              <p className="pt-call__status-title t-title">
                {status === 'live' ? <span className="pt-call__live-dot" aria-hidden="true" /> : null}
                {copy.title}
              </p>
              <p className="pt-call__hint t-callout t-2">{hint}</p>
              {action ? <div className="pt-call__action">{action}</div> : null}
            </>
          ) : null}
        </div>

        {agreed && live.mediaError && !dead ? (
          <div className="pt-call__alert" role="alert">
            <ShieldAlert size={20} aria-hidden="true" />
            <p className="t-footnote">
              {live.mediaError === 'permission'
                ? t.media.permission
                : live.mediaError === 'no_device'
                  ? t.media.no_device
                  : t.media.other}
            </p>
            <Button variant="secondary" size="sm" onClick={retryMedia}>
              {t.retry}
            </Button>
          </div>
        ) : null}

        <div className="pt-call__controls">
          <IconButton
            label={micOn ? t.mute : t.unmute}
            size={56}
            active={!micOn}
            disabled={!agreed || dead}
            onClick={() => setMicOn((v) => !v)}
          >
            {micOn ? <Mic size={24} /> : <MicOff size={24} />}
          </IconButton>
          <IconButton
            label={camOn ? t.camOff : t.camOn}
            size={56}
            active={!camOn}
            disabled={!agreed || dead}
            onClick={() => setCamOn((v) => !v)}
          >
            {camOn ? <Video size={24} /> : <VideoOff size={24} />}
          </IconButton>
          <IconButton label={t.flip} size={56} busy={flipping} disabled={!connected || !camOn} onClick={() => void flip()}>
            <SwitchCamera size={24} />
          </IconButton>
          <IconButton label={t.leave} variant="destructive" size={64} onClick={leave}>
            <PhoneOff size={26} />
          </IconButton>
        </div>
      </div>

      {/* `propagate`: when the whole screen is dismissed, the notice leaves with it. */}
      <AnimatePresence propagate>
        {noticeReady && !agreed ? (
          <CallNotice key="notice" onContinue={() => setAgreed(true)} onCancel={() => useUi.getState().close()} />
        ) : null}
      </AnimatePresence>
    </Screen>
  );
}

function CallNotice({ onContinue, onCancel }: { onContinue(): void; onCancel(): void }) {
  const t = useStrings(strings);
  const link = useLink((s) => s.status);
  return (
    <Sheet ariaLabel={t.noticeTitle} onClose={onCancel}>
      <div className="pt-notice">
        <span className="pt-notice__icon" aria-hidden="true">
          <MonitorPlay size={28} />
        </span>
        <h2 className="pt-notice__title t-title">{t.noticeTitle}</h2>
        <ul className="pt-notice__points t-callout">
          <li>
            <MonitorPlay size={20} aria-hidden="true" />
            {t.noticePublic}
          </li>
          <li>
            <Timer size={20} aria-hidden="true" />
            {t.noticeDelay}
          </li>
          <li>
            <Hand size={20} aria-hidden="true" />
            {t.noticeBlur}
          </li>
        </ul>
        {link !== 'online' ? (
          <p className="pt-notice__link t-footnote">{link === 'weak' ? t.noticeWeak : t.noticeOffline}</p>
        ) : null}
        <div className="pt-notice__buttons">
          <Button size="lg" block onClick={onContinue}>
            {t.continue}
          </Button>
          <Button variant="ghost" block onClick={onCancel}>
            {t.cancel}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
