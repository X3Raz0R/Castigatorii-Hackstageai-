import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { RotateCw, SignalLow, VideoOff, WifiOff } from 'lucide-react';
import { Button, Spinner } from '@/ui';
import { useStrings } from '@/lib/i18n';
import { useLink } from '@/state/link';
import { AudioSink } from './AudioSink';
import { pickPublisher } from './identity';
import { strings } from './strings';
import { useLiveRoom } from './useLiveRoom';
import type { LiveRoom } from './useLiveRoom';
import { VideoTile } from './VideoTile';
import { liveViewState } from './viewState';
import type { LiveViewState } from './viewState';
import './rtc.css';

export interface LiveViewProps {
  /** Unscoped room name, e.g. `rooms.stagePov(stageId, povId)` or `rooms.portal(gateId)`. */
  room: string;
  /** Small caption over the video, e.g. the point-of-view name. */
  label?: string;
  fit?: 'cover' | 'contain';
  onState?: (state: LiveViewState) => void;
  /**
   * Only show a publisher whose identity starts with this (`'portal:'`,
   * `'stagecam:'`). Without it, the first participant sending video is shown.
   */
  publisherPrefix?: string;
  /** Play the publisher's sound too. Turn off for thumbnails. Default true. */
  audio?: boolean;
  /** Set false to stay disconnected (e.g. an off-screen tile). Default true. */
  enabled?: boolean;
  /**
   * Reuse a connection you already hold with `useLiveRoom` for the same room
   * (a portal call that both publishes and watches). Joining twice with one
   * identity would kick the first connection out.
   */
  session?: LiveRoom;
  className?: string;
}

/**
 * Viewer for a one-publisher room (a stage camera or a portal). Fills its
 * parent and inherits its border radius. Never pulls video on a weak link
 * until the user taps.
 */
export function LiveView({
  room,
  label,
  fit = 'cover',
  onState,
  publisherPrefix,
  audio = true,
  enabled = true,
  session,
  className,
}: LiveViewProps) {
  const t = useStrings(strings);
  const link = useLink((s) => s.status);
  // Only the shown publisher is downloaded, and its audio only when this view is audible.
  const own = useLiveRoom({
    room,
    enabled: enabled && !session,
    subscribe: { ...(publisherPrefix ? { identityPrefix: publisherPrefix } : {}), audio },
  });
  const live = session ?? own;

  const publisher = pickPublisher(live.remote, publisherPrefix);
  const state = liveViewState({
    room: live.state,
    videoPaused: live.videoPaused,
    publisher: publisher && { hasVideo: publisher.hasVideo, hasTrack: Boolean(publisher.videoTrack) },
  });

  const onStateRef = useRef(onState);
  useEffect(() => {
    onStateRef.current = onState;
  });
  useEffect(() => {
    onStateRef.current?.(state);
  }, [state]);

  let overlay: ReactNode = null;
  if (state === 'connecting') {
    overlay = (
      <div className="nb-live__state" role="status">
        <Spinner size={24} />
        <p className="nb-live__title t-footnote">{t.connecting}</p>
      </div>
    );
  } else if (state === 'reconnecting') {
    const offline = link === 'offline';
    overlay = (
      <div className="nb-live__state" role="status">
        {offline ? (
          <span className="nb-live__icon">
            <WifiOff size={20} aria-hidden />
          </span>
        ) : (
          <Spinner size={24} />
        )}
        <p className="nb-live__title t-footnote">{offline ? t.offline : t.reconnecting}</p>
        {offline ? <p className="nb-live__hint t-footnote">{t.offlineHint}</p> : null}
      </div>
    );
  } else if (state === 'waiting') {
    overlay = (
      <div className="nb-live__state" role="status">
        <span className="nb-live__icon">
          <VideoOff size={20} aria-hidden />
        </span>
        <p className="nb-live__title t-footnote">{t.waiting}</p>
        <p className="nb-live__hint t-footnote">{t.waitingHint}</p>
      </div>
    );
  } else if (state === 'paused') {
    overlay = (
      <button type="button" className="nb-live__state" onClick={live.loadVideo}>
        <span className="nb-live__icon">
          <SignalLow size={20} aria-hidden />
        </span>
        <span className="nb-live__title t-footnote">{t.paused}</span>
        <span className="nb-live__action t-footnote">{t.pausedAction}</span>
      </button>
    );
  } else if (state === 'not_configured') {
    overlay = (
      <div className="nb-live__state">
        <span className="nb-live__icon">
          <VideoOff size={20} aria-hidden />
        </span>
        <p className="nb-live__title t-footnote">{t.notConfigured}</p>
        <p className="nb-live__hint t-footnote">{t.notConfiguredHint}</p>
      </div>
    );
  } else if (state === 'error') {
    overlay = (
      <div className="nb-live__state" role="alert">
        <p className="nb-live__title t-footnote">
          {live.errorCode === 'taken' ? t.errorTaken : t.error}
        </p>
        <Button
          className="nb-live__retry"
          variant="secondary"
          size="sm"
          icon={<RotateCw size={16} aria-hidden />}
          onClick={live.retry}
        >
          {t.retry}
        </Button>
      </div>
    );
  }

  const isLive = state === 'live';
  const quality = live.local.connectionQuality;

  return (
    <div className={className ? `nb-live ${className}` : 'nb-live'} data-state={state}>
      <div className="nb-live__stage">
        <VideoTile track={isLive ? publisher?.videoTrack : null} fit={fit} />
      </div>
      {audio && publisher?.audioTrack ? <AudioSink track={publisher.audioTrack} /> : null}
      {overlay}
      {isLive ? (
        <div className="nb-live__top">
          <span className="nb-live__badge glass t-caption">
            <span className="nb-live__badge-dot" aria-hidden />
            {t.live}
          </span>
          <span className="nb-live__quality glass" role="img" aria-label={t.quality[quality]}>
            <span className="nb-live__quality-dot" data-q={quality} />
          </span>
        </div>
      ) : null}
      {label ? <span className="nb-live__label glass t-footnote truncate">{label}</span> : null}
    </div>
  );
}
