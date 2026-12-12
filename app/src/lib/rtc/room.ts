/**
 * LiveKit rooms tuned for a festival link: adaptive stream + dynacast +
 * simulcast with a 180p layer, 360p/15 fps camera capped at ~250 kbps,
 * 24 kbps Opus with DTX and RED, and a reconnect policy that never gives up.
 *
 * Tokens come from `backend.rtcToken`, which throws NibiError('not_configured')
 * when there are no LiveKit keys — callers treat that as a state, not a crash
 * (see `rtcErrorCode`).
 */
import {
  LogLevel,
  Room,
  Track,
  VideoPreset,
  VideoQuality,
  facingModeFromLocalTrack,
  setLogLevel,
} from 'livekit-client';
import type {
  LocalTrackPublication,
  LocalVideoTrack,
  ReconnectPolicy,
  RoomOptions,
  VideoCaptureOptions,
} from 'livekit-client';
import { backend } from '@/lib/backend';
import { NibiError } from '@shared/contracts';
import {
  PUBLISH_AUDIO_BITRATE,
  PUBLISH_VIDEO,
  PUBLISH_VIDEO_LOW,
  reconnectDelayMs,
  wantsTrack,
} from './presets';
import type { PublishPlan, QualityLevel, SubscribeFilter, SubscribePlan } from './presets';

setLogLevel(LogLevel.warn);

export type CameraFacing = 'user' | 'environment';

export interface ConnectRoomOptions {
  /** Unscoped room name from `rooms.*` in shared/contracts.ts. */
  room: string;
  canPublish: boolean;
  /** Display name for other participants (best effort, see below). */
  name?: string;
  /**
   * Subscribe to every remote track on join (default). `useLiveRoom` turns this
   * off and subscribes by hand so no video is pulled on a weak link.
   */
  autoSubscribe?: boolean;
  /** Abort to cancel a connect in flight (unmount, room change). */
  signal?: AbortSignal;
}

const keepTrying: ReconnectPolicy = {
  nextRetryDelayInMs: (ctx) => {
    // Jitter so a whole crowd that lost the same cell does not reconnect in one burst.
    return reconnectDelayMs(ctx.retryCount);
  },
};

function cameraCapture(facing: CameraFacing): VideoCaptureOptions {
  return {
    facingMode: facing,
    resolution: {
      width: PUBLISH_VIDEO.width,
      height: PUBLISH_VIDEO.height,
      frameRate: PUBLISH_VIDEO.maxFramerate,
    },
  };
}

export function roomOptions(): RoomOptions {
  return {
    // pixelDensity 1: ask for the layer that fits the CSS box, not the 3x phone screen.
    adaptiveStream: { pixelDensity: 1, pauseVideoInBackground: true },
    dynacast: true,
    stopLocalTrackOnUnpublish: true,
    disconnectOnPageLeave: true,
    reconnectPolicy: keepTrying,
    videoCaptureDefaults: cameraCapture('user'),
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
    publishDefaults: {
      simulcast: true,
      videoCodec: 'vp8',
      videoEncoding: {
        maxBitrate: PUBLISH_VIDEO.maxBitrate,
        maxFramerate: PUBLISH_VIDEO.maxFramerate,
      },
      videoSimulcastLayers: [
        new VideoPreset(
          PUBLISH_VIDEO_LOW.width,
          PUBLISH_VIDEO_LOW.height,
          PUBLISH_VIDEO_LOW.maxBitrate,
          PUBLISH_VIDEO_LOW.maxFramerate,
        ),
      ],
      audioPreset: { maxBitrate: PUBLISH_AUDIO_BITRATE },
      dtx: true,
      red: true,
      forceStereo: false,
    },
  };
}

function aborted(): DOMException {
  return new DOMException('Connection cancelled', 'AbortError');
}

export function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/** Fetches a grant and connects. Rejects with the NibiError from the backend untouched. */
export async function connectRoom(opts: ConnectRoomOptions): Promise<Room> {
  const grant = await backend.rtcToken(opts.room, { canPublish: opts.canPublish });
  if (opts.signal?.aborted) throw aborted();

  const room = new Room(roomOptions());
  try {
    await room.connect(grant.url, grant.token, {
      autoSubscribe: opts.autoSubscribe ?? true,
      // Generous timeouts: on EDGE the websocket alone can take many seconds.
      websocketTimeout: 20_000,
      peerConnectionTimeout: 25_000,
      maxRetries: 2,
      subscriberAllowPause: true,
    });
  } catch (err) {
    void room.disconnect().catch(() => undefined);
    throw err;
  }
  if (opts.signal?.aborted) {
    void room.disconnect().catch(() => undefined);
    throw aborted();
  }

  if (opts.name && opts.canPublish) {
    // The token already carries a name; renaming needs a grant the demo token
    // does not include, so a refusal here is expected and harmless.
    void room.localParticipant.setName(opts.name).catch(() => undefined);
  }
  return room;
}

// ───────────────────────────── publishing ─────────────────────────────

const facingByRoom = new WeakMap<Room, CameraFacing>();

function cameraPublication(room: Room): LocalTrackPublication | undefined {
  return room.localParticipant.getTrackPublication(Track.Source.Camera);
}

export function localCameraTrack(room: Room): LocalVideoTrack | undefined {
  return cameraPublication(room)?.videoTrack;
}

export function cameraFacing(room: Room): CameraFacing {
  const remembered = facingByRoom.get(room);
  if (remembered) return remembered;
  const track = localCameraTrack(room);
  if (!track) return 'user';
  return facingModeFromLocalTrack(track).facingMode === 'environment' ? 'environment' : 'user';
}

/** Starts (or resumes) the camera. Throws the getUserMedia error if permission is denied. */
export async function publishCamera(room: Room, facing?: CameraFacing): Promise<void> {
  const want = facing ?? facingByRoom.get(room) ?? 'user';
  await room.localParticipant.setCameraEnabled(true, cameraCapture(want));
  facingByRoom.set(room, want);
}

export async function publishMic(room: Room): Promise<void> {
  await room.localParticipant.setMicrophoneEnabled(true);
}

export async function setCameraEnabled(room: Room, enabled: boolean): Promise<void> {
  if (enabled) await publishCamera(room);
  else await room.localParticipant.setCameraEnabled(false);
}

export async function setMicEnabled(room: Room, enabled: boolean): Promise<void> {
  await room.localParticipant.setMicrophoneEnabled(enabled);
}

/** Switches front/back camera in place; returns the facing now in use. */
export async function flipCamera(room: Room): Promise<CameraFacing> {
  const next: CameraFacing = cameraFacing(room) === 'user' ? 'environment' : 'user';
  const track = localCameraTrack(room);
  if (track) await track.restartTrack(cameraCapture(next));
  // With the camera off, just remember the choice for the next publishCamera.
  facingByRoom.set(room, next);
  return next;
}

// ──────────────────────────── link adaptation ─────────────────────────

const QUALITY: Record<QualityLevel, VideoQuality> = {
  low: VideoQuality.LOW,
  medium: VideoQuality.MEDIUM,
  high: VideoQuality.HIGH,
};

/** Caps the simulcast layer requested for every subscribed remote video. */
export function setVideoQuality(room: Room, quality: QualityLevel): void {
  for (const participant of room.remoteParticipants.values()) {
    for (const pub of participant.videoTrackPublications.values()) {
      if (pub.isDesired) pub.setVideoQuality(QUALITY[quality]);
    }
  }
}

/**
 * Subscribes to remote audio and, depending on the plan, remote video, limited
 * by `filter` (one publisher, no audio for a silent tile). Everything else is
 * unsubscribed so it costs no bandwidth. Safe to call repeatedly.
 */
export function applySubscribePlan(room: Room, plan: SubscribePlan, filter?: SubscribeFilter): void {
  for (const participant of room.remoteParticipants.values()) {
    for (const pub of participant.trackPublications.values()) {
      if (pub.kind !== Track.Kind.Audio && pub.kind !== Track.Kind.Video) continue;
      const kind = pub.kind === Track.Kind.Audio ? 'audio' : 'video';
      const want = wantsTrack(participant.identity, kind, plan, filter);
      if (pub.isDesired !== want) pub.setSubscribed(want);
      if (want && kind === 'video') pub.setVideoQuality(QUALITY[plan.quality]);
    }
  }
}

/** Pauses or resumes sending camera frames without touching the user's camera toggle. */
export async function applyPublishPlan(room: Room, plan: PublishPlan): Promise<void> {
  const pub = cameraPublication(room);
  const track = pub?.videoTrack;
  if (!pub || !track) return;
  if (plan.video) {
    if (pub.isUpstreamPaused) await pub.resumeUpstream();
    track.setPublishingQuality(QUALITY[plan.quality]);
  } else if (!pub.isUpstreamPaused) {
    await pub.pauseUpstream();
  }
}

/** Stops local capture, leaves the room and releases everything. */
export async function stopAll(room: Room): Promise<void> {
  facingByRoom.delete(room);
  try {
    await room.disconnect(true);
  } catch {
    // Already gone — nothing left to release.
  }
}

// ─────────────────────────────── errors ───────────────────────────────

export type RtcErrorCode =
  | 'not_configured'
  | 'offline'
  /** Camera or microphone permission refused. */
  | 'permission'
  | 'no_device'
  /** The same identity joined this room from another screen or device. */
  | 'taken'
  | 'unknown';

/** Maps anything thrown by the backend, LiveKit or getUserMedia to a small set the UI can word. */
export function rtcErrorCode(err: unknown): RtcErrorCode {
  if (err instanceof NibiError) {
    if (err.code === 'not_configured') return 'not_configured';
    if (err.code === 'offline') return 'offline';
    return 'unknown';
  }
  if (typeof err === 'object' && err !== null) {
    // A NibiError from a second copy of the module still carries its code.
    const code = (err as { code?: unknown }).code;
    if (code === 'not_configured' || code === 'offline') return code;
    const name = (err as { name?: unknown }).name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'permission';
    if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'OverconstrainedError') {
      return 'no_device';
    }
  }
  return 'unknown';
}

export function isNotConfigured(err: unknown): boolean {
  return rtcErrorCode(err) === 'not_configured';
}
