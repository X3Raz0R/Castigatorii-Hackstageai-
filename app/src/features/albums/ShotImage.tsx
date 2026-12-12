import { useEffect, useRef, useState } from 'react';
import type { MediaPart, Shot } from '@shared/v2';
import { BLANK_POSTER } from '@/lib/blankPoster';
import { useRelay } from '@/lib/relay';
import { cachedMediaUrl, mediaUrl } from '@/state/shots';
import { cx } from '@/ui';
import { cachedPoster, posterOf } from './poster';
import './albums.css';

export interface ShotImageProps {
  shot: Shot;
  part?: MediaPart;
  className?: string;
  /** Decode right away (full-screen views). Grids leave it off. */
  eager?: boolean;
  /** Videos: play in a loop. Off shows the first frame. */
  playing?: boolean;
  /** Videos: with sound. */
  sound?: boolean;
  alt?: string;
}

/** One lost request during a Wi-Fi hiccup must not leave the tile empty. */
const RETRY_MS = 1500;
const MAX_RETRIES = 4;

/** A shot's photo or video, filling its box. Finds the bytes on the phone first, then on the relay. */
export function ShotImage({ shot, part = 'main', className, eager = false, playing = false, sound = false, alt = '' }: ShotImageProps) {
  // A remote photo that failed while offline is tried again when the relay returns.
  const online = useRelay((s) => s.status === 'online');
  const [url, setUrl] = useState(() => cachedMediaUrl(shot, part));
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const failed = useRef(false);
  const again = useRef<ReturnType<typeof setTimeout>>(undefined);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let live = true;
    void mediaUrl(shot, part).then((u) => {
      if (live) setUrl(u);
    });
    return () => {
      live = false;
    };
  }, [shot.id, part, online]);

  useEffect(() => {
    if (online && failed.current) {
      failed.current = false;
      setAttempt((n) => n + 1);
    }
  }, [online]);

  const fail = () => {
    failed.current = true;
    if (!online || attempt >= MAX_RETRIES) return;
    clearTimeout(again.current);
    again.current = setTimeout(() => {
      failed.current = false;
      setAttempt((n) => n + 1);
    }, RETRY_MS);
  };
  useEffect(() => () => clearTimeout(again.current), []);

  const isVideo = shot.media === 'video' && part === 'main';
  const [poster, setPoster] = useState(() => (isVideo ? cachedPoster(shot.id) : null));

  useEffect(() => {
    if (!isVideo || !url || poster) return;
    let live = true;
    void posterOf(shot.id, url).then((p) => {
      if (!live) return;
      if (p) setPoster(p);
      else fail();
    });
    return () => {
      live = false;
    };
  }, [isVideo, shot.id, url, attempt]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !playing) return;
    // Sound may be refused before the first touch: then play silently.
    v.play().catch(() => {
      v.muted = true;
      v.play().catch(() => {});
    });
  }, [playing, url]);

  if (isVideo && playing && url) {
    return (
      <video
        key={attempt}
        ref={videoRef}
        className={cx('al-img', (loaded || poster) && 'is-loaded', className)}
        src={url}
        poster={poster ?? BLANK_POSTER}
        muted={!sound}
        loop
        playsInline
        preload="auto"
        aria-label={alt || undefined}
        onLoadedData={() => setLoaded(true)}
        onError={fail}
      />
    );
  }

  const src = isVideo ? poster : url;
  const cls = cx('al-img', loaded && 'is-loaded', className);
  if (!src) return <span className={cls} aria-hidden="true" />;
  return (
    <img
      key={attempt}
      className={cls}
      src={src}
      alt={alt}
      draggable={false}
      decoding={eager ? 'sync' : 'async'}
      loading={eager ? 'eager' : 'lazy'}
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0) setLoaded(true);
      }}
      onLoad={() => setLoaded(true)}
      onError={fail}
    />
  );
}
