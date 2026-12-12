/**
 * Publishing side of a stage camera: a phone pointed at the stage sends its
 * back camera to `rooms.stagePov(stageId, 'cam1')` as `identities.stageCam(...)`.
 *
 * The camera preview is a plain getUserMedia stream so it works with no
 * LiveKit keys and no signal; "Go live" publishes that same track, so the
 * camera never reopens (and never re-prompts) when going on air.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { DisconnectReason, Room, RoomEvent, Track } from 'livekit-client';
import type { LocalTrackPublication } from 'livekit-client';
import { identities } from '@shared/contracts';
import { backend } from '@/lib/backend';
import { rtcConfigured } from '@/lib/env';
import { PUBLISH_VIDEO, rtcErrorCode } from '@/lib/rtc';
import type { CameraFacing, RtcErrorCode } from '@/lib/rtc';
import { roomOptions } from '@/lib/rtc/room';
import { meterRoom } from '@/lib/rtc/mediaMeter';
import { STAGE_CAM_POV, stageCamRoom } from './povs';

export type PreviewState = 'starting' | 'ready' | 'permission' | 'no_device';
export type AirState = 'off' | 'connecting' | 'live' | 'reconnecting';

export interface StageCam {
  preview: PreviewState;
  stream: MediaStream | null;
  facing: CameraFacing;
  air: AirState;
  /** Why the last go-live attempt (or the live session) failed. */
  error: RtcErrorCode | 'mic' | null;
  configured: boolean;
  viewers: number;
  /** Upstream video bitrate in kbps while live, if the browser reports it. */
  kbps: number | null;
  liveSince: number | null;
  /** Screen wake lock held. */
  awake: boolean;
  goLive(stageId: string, name: string, withMic: boolean): Promise<void>;
  end(): void;
  flip(): Promise<void>;
  retryPreview(): void;
  setMic(enabled: boolean): Promise<void>;
}

function videoConstraints(facing: CameraFacing): MediaTrackConstraints {
  return {
    facingMode: { ideal: facing },
    width: { ideal: PUBLISH_VIDEO.width },
    height: { ideal: PUBLISH_VIDEO.height },
    frameRate: { ideal: PUBLISH_VIDEO.maxFramerate, max: 30 },
  };
}

function previewError(err: unknown): PreviewState {
  return rtcErrorCode(err) === 'permission' ? 'permission' : 'no_device';
}

interface WakeLockLike {
  release(): Promise<void>;
  addEventListener(type: 'release', cb: () => void): void;
}

/** Screen Wake Lock where the WebView has it; the caller tells the user otherwise. */
function useWakeLock(enabled: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockLike> } }).wakeLock;
    if (!enabled || !wl) {
      setHeld(false);
      return;
    }
    let lock: WakeLockLike | null = null;
    let disposed = false;
    const acquire = (): void => {
      if (document.hidden || lock) return;
      wl.request('screen').then(
        (l) => {
          if (disposed) {
            void l.release().catch(() => undefined);
            return;
          }
          lock = l;
          setHeld(true);
          // The system drops the lock when the app is hidden; take it again on return.
          l.addEventListener('release', () => {
            lock = null;
            if (!disposed) setHeld(false);
          });
        },
        () => setHeld(false),
      );
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => undefined);
      lock = null;
    };
  }, [enabled]);
  return held;
}

export function useStageCam(): StageCam {
  const [facing, setFacing] = useState<CameraFacing>('environment');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [preview, setPreview] = useState<PreviewState>('starting');
  const [attempt, setAttempt] = useState(0);
  const [air, setAir] = useState<AirState>('off');
  const [error, setError] = useState<StageCam['error']>(null);
  const [viewers, setViewers] = useState(0);
  const [kbps, setKbps] = useState<number | null>(null);
  const [liveSince, setLiveSince] = useState<number | null>(null);

  const roomRef = useRef<Room | null>(null);
  const videoPub = useRef<LocalTrackPublication | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  /** Bumped on every go-live / end so a connect that finishes late is thrown away. */
  const session = useRef(0);
  const stopMeter = useRef<(() => void) | null>(null);

  const awake = useWakeLock(true);

  // ── camera preview ──
  useEffect(() => {
    let cancelled = false;
    setPreview('starting');
    if (!navigator.mediaDevices?.getUserMedia) {
      setPreview('no_device');
      return;
    }
    // Release the current camera first: Android WebViews cannot hold the front
    // and back cameras at once, so asking before stopping fails a flip.
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    navigator.mediaDevices.getUserMedia({ video: videoConstraints(facing), audio: false }).then(
      (s) => {
        if (cancelled) {
          s.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = s;
        setStream(s);
        setPreview('ready');
        const track = s.getVideoTracks()[0];
        // Already on air: hand the new track to the publication; viewers see a short freeze.
        const pub = videoPub.current;
        if (pub?.videoTrack && track) void pub.videoTrack.replaceTrack(track, true).catch(() => undefined);
      },
      (err: unknown) => {
        if (!cancelled) setPreview(previewError(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [facing, attempt]);

  // Release the camera when the screen closes.
  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    },
    [],
  );

  const teardown = useCallback((): void => {
    session.current += 1;
    const room = roomRef.current;
    roomRef.current = null;
    videoPub.current = null;
    stopMeter.current?.();
    stopMeter.current = null;
    setAir('off');
    setViewers(0);
    setKbps(null);
    setLiveSince(null);
    if (room) {
      // Unpublish without stopping: the preview keeps using the same camera track.
      for (const pub of room.localParticipant.trackPublications.values()) {
        if (pub.track && pub.source === Track.Source.Camera) {
          void room.localParticipant.unpublishTrack(pub.track, false).catch(() => undefined);
        }
      }
      void room.disconnect(false).catch(() => undefined);
    }
  }, []);

  useEffect(() => teardown, [teardown]);

  // ── bitrate ──
  useEffect(() => {
    if (air !== 'live') return;
    const timer = setInterval(() => {
      const bits = videoPub.current?.videoTrack?.currentBitrate ?? 0;
      setKbps(bits > 0 ? Math.round(bits / 1000) : null);
    }, 2000);
    return () => clearInterval(timer);
  }, [air]);

  const goLive = useCallback(
    async (stageId: string, name: string, withMic: boolean): Promise<void> => {
      const track = streamRef.current?.getVideoTracks()[0];
      if (!track || roomRef.current) return;
      setError(null);
      if (!rtcConfigured) {
        setError('not_configured');
        return;
      }
      const mine = ++session.current;
      setAir('connecting');
      const room = new Room(roomOptions());
      try {
        // The phone publishes as the stage-cam device, not as its user, so viewers'
        // `publisherPrefix` finds it and a second phone on the same stage takes over.
        const grant = await backend.rtcToken(stageCamRoom(stageId), {
          identity: identities.stageCam(stageId, STAGE_CAM_POV),
          name,
          canPublish: true,
        });
        if (mine !== session.current) return;
        await room.connect(grant.url, grant.token, { autoSubscribe: false, websocketTimeout: 20_000, peerConnectionTimeout: 25_000, maxRetries: 2 });
        if (mine !== session.current) {
          void room.disconnect().catch(() => undefined);
          return;
        }
        roomRef.current = room;
        stopMeter.current?.();
        stopMeter.current = meterRoom(room);

        const count = (): void => setViewers(room.remoteParticipants.size);
        room
          .on(RoomEvent.ParticipantConnected, count)
          .on(RoomEvent.ParticipantDisconnected, count)
          .on(RoomEvent.Reconnecting, () => setAir('reconnecting'))
          .on(RoomEvent.Reconnected, () => setAir('live'))
          .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
            if (roomRef.current !== room || reason === DisconnectReason.CLIENT_INITIATED) return;
            setError(reason === DisconnectReason.DUPLICATE_IDENTITY ? 'taken' : 'unknown');
            teardown();
          });
        count();

        videoPub.current = await room.localParticipant.publishTrack(track, {
          source: Track.Source.Camera,
          name: 'stage',
        });
        if (mine !== session.current) return;
        setAir('live');
        setLiveSince(Date.now());

        if (withMic) {
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
          } catch {
            setError('mic');
          }
        }
      } catch (err) {
        if (mine !== session.current) return;
        setError(rtcErrorCode(err));
        teardown();
      }
    },
    [teardown],
  );

  const setMic = useCallback(async (enabled: boolean): Promise<void> => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(enabled);
      setError((e) => (e === 'mic' ? null : e));
    } catch {
      setError('mic');
    }
  }, []);

  const flip = useCallback(async (): Promise<void> => {
    setFacing((f) => (f === 'environment' ? 'user' : 'environment'));
  }, []);

  return {
    preview,
    stream,
    facing,
    air,
    error,
    configured: rtcConfigured,
    viewers,
    kbps,
    liveSince,
    awake,
    goLive,
    end: teardown,
    flip,
    retryPreview: () => setAttempt((n) => n + 1),
    setMic,
  };
}
