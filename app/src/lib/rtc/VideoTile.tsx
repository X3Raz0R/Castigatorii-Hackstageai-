import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Play } from 'lucide-react';
import type { Track } from 'livekit-client';
import { useStrings } from '@/lib/i18n';
import { strings } from './strings';
import './rtc.css';

export interface VideoTileProps {
  /** A local or remote LiveKit video track; nothing is rendered over the backdrop without one. */
  track?: Track | null;
  fit?: 'cover' | 'contain';
  /** Flip horizontally — use for the front camera preview. */
  mirror?: boolean;
  /** Video tracks carry no audio (see <AudioSink>), so muted stays on unless you know better. */
  muted?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Fires when the first frame is on screen. */
  onPlaying?: () => void;
  /** Shown behind the video: a poster, an avatar, a placeholder. */
  children?: ReactNode;
}

/** Attaches a track to a <video> and recovers from a refused autoplay with a tap. */
export function VideoTile({
  track,
  fit = 'cover',
  mirror = false,
  muted = true,
  className,
  style,
  onPlaying,
  children,
}: VideoTileProps) {
  const t = useStrings(strings);
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const onPlayingRef = useRef(onPlaying);
  useEffect(() => {
    onPlayingRef.current = onPlaying;
  });

  const play = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.play().then(
      () => setBlocked(false),
      (err: unknown) => {
        // AbortError just means a newer load replaced this one.
        if (err instanceof DOMException && err.name === 'NotAllowedError') setBlocked(true);
      },
    );
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return;

    const onFrame = () => {
      setPlaying(true);
      setBlocked(false);
      onPlayingRef.current?.();
    };
    el.addEventListener('playing', onFrame);
    track.attach(el);
    el.muted = muted;
    play();

    return () => {
      el.removeEventListener('playing', onFrame);
      track.detach(el);
      setPlaying(false);
      setBlocked(false);
    };
    // `muted` is applied by the effect below; re-attaching for it would flash.
  }, [track, play]);

  useEffect(() => {
    if (ref.current) ref.current.muted = muted;
  }, [muted]);

  return (
    <div
      className={className ? `nb-rtc-tile ${className}` : 'nb-rtc-tile'}
      style={style}
      data-playing={playing}
    >
      {children}
      <video
        ref={ref}
        className="nb-rtc-tile__video"
        style={{ objectFit: fit }}
        data-mirror={mirror}
        playsInline
        autoPlay
        muted
        disablePictureInPicture
      />
      {track && blocked ? (
        <button type="button" className="nb-rtc-tile__tap" onClick={play}>
          <span className="nb-rtc-tile__tap-icon glass">
            <Play size={24} aria-hidden />
          </span>
          <span className="t-footnote">{t.tapToPlay}</span>
        </button>
      ) : null}
    </div>
  );
}
