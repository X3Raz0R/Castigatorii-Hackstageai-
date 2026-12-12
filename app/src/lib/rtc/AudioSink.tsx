import { useEffect, useRef } from 'react';
import type { Track } from 'livekit-client';
import type { RemotePeer } from './useLiveRoom';

export interface AudioSinkProps {
  /** A remote LiveKit audio track. */
  track?: Track | null;
  muted?: boolean;
  /** 0–1 */
  volume?: number;
}

/**
 * Invisible <audio> for one remote track. If the browser refuses to start
 * sound without a gesture, playback begins on the next tap anywhere.
 */
export function AudioSink({ track, muted = false, volume = 1 }: AudioSinkProps) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return;

    let unlock: (() => void) | null = null;
    const clearUnlock = () => {
      if (!unlock) return;
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      unlock = null;
    };
    const start = () => {
      el.play().then(clearUnlock, (err: unknown) => {
        if (!(err instanceof DOMException) || err.name !== 'NotAllowedError' || unlock) return;
        unlock = () => start();
        document.addEventListener('pointerdown', unlock);
        document.addEventListener('keydown', unlock);
      });
    };

    track.attach(el);
    start();

    return () => {
      clearUnlock();
      track.detach(el);
    };
  }, [track]);

  // Applied after attach, which resets `muted` on the element.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = muted;
    el.volume = Math.max(0, Math.min(1, volume));
  }, [track, muted, volume]);

  return <audio ref={ref} autoPlay style={{ display: 'none' }} />;
}

export interface RoomAudioProps {
  /** `useLiveRoom().remote` */
  peers: readonly RemotePeer[];
  muted?: boolean;
  volume?: number;
}

/** Plays every remote participant's audio — drop it once into a call screen. */
export function RoomAudio({ peers, muted, volume }: RoomAudioProps) {
  return (
    <>
      {peers.map((peer) =>
        peer.audioTrack ? (
          <AudioSink key={peer.identity} track={peer.audioTrack} muted={muted} volume={volume} />
        ) : null,
      )}
    </>
  );
}
