/**
 * React binding for one LiveKit room.
 *
 * Follows the link: on `weak` it drops remote video (audio stays), pauses the
 * local camera upstream and reports `videoPaused`; on `offline` it reports
 * `reconnecting` and lets LiveKit keep retrying. Missing LiveKit keys surface
 * as the `not_configured` state, never as a thrown error.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConnectionState, DisconnectReason, RoomEvent, Track } from 'livekit-client';
import type {
  LocalVideoTrack,
  RemoteAudioTrack,
  RemoteParticipant,
  RemoteTrackPublication,
  RemoteVideoTrack,
  Room,
} from 'livekit-client';
import { useLink } from '@/state/link';
import { SUBSCRIBE_RAMP_MS, publishPlanFor, reconnectDelayMs, subscribePlanFor } from './presets';
import type { SubscribeFilter } from './presets';
import { meterRoom } from './mediaMeter';
import {
  applyPublishPlan,
  applySubscribePlan,
  cameraFacing,
  connectRoom,
  flipCamera,
  isAbort,
  rtcErrorCode,
  setCameraEnabled,
  setMicEnabled,
  stopAll,
} from './room';
import type { CameraFacing, RtcErrorCode } from './room';

export type LiveRoomState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'not_configured';

export type PeerQuality = 'excellent' | 'good' | 'poor' | 'lost' | 'unknown';

export interface RemotePeer {
  identity: string;
  name: string;
  /** Present only while subscribed and unmuted — attach it with <VideoTile>. */
  videoTrack?: RemoteVideoTrack;
  audioTrack?: RemoteAudioTrack;
  /** The peer is publishing video, whether or not we are pulling it right now. */
  hasVideo: boolean;
  micMuted: boolean;
  speaking: boolean;
  connectionQuality: PeerQuality;
}

export interface LocalPeer {
  videoTrack?: LocalVideoTrack;
  micEnabled: boolean;
  camEnabled: boolean;
  facing: CameraFacing;
  connectionQuality: PeerQuality;
}

export interface UseLiveRoomOptions {
  /** Unscoped room name from `rooms.*`; null/'' keeps the hook idle. */
  room: string | null | undefined;
  /**
   * `false`/omitted joins as a viewer. An object joins as a publisher and turns
   * mic/camera on accordingly; changing it later re-syncs both.
   */
  publish?: { audio: boolean; video: boolean } | false;
  enabled: boolean;
  /** Display name shown to the other side. */
  name?: string;
  /** Download only what is shown: one publisher, and audio only when audible. */
  subscribe?: SubscribeFilter;
}

export interface LiveRoom {
  state: LiveRoomState;
  /** Raw message for logs / a details line; word the UI from `errorCode`. */
  error: string | null;
  errorCode: RtcErrorCode | null;
  /** Camera or mic could not start (permission, no device). The room stays up. */
  mediaError: RtcErrorCode | null;
  remote: RemotePeer[];
  local: LocalPeer;
  /** Video is held back because the link is weak; audio keeps flowing. */
  videoPaused: boolean;
  setMic: (enabled: boolean) => Promise<void>;
  setCam: (enabled: boolean) => Promise<void>;
  flip: () => Promise<void>;
  /** Leaves the room and stays idle until `retry()` or the room/enabled inputs change. */
  disconnect: () => void;
  /** User override on a weak link: load video anyway (lowest layer only). */
  loadVideo: () => void;
  /** Reconnect after `error` or `disconnect()`. */
  retry: () => void;
}

interface Snapshot {
  remote: RemotePeer[];
  local: LocalPeer;
}

const IDLE_LOCAL: LocalPeer = {
  micEnabled: false,
  camEnabled: false,
  facing: 'user',
  connectionQuality: 'unknown',
};
const EMPTY: Snapshot = { remote: [], local: IDLE_LOCAL };

/** Tries the first connect this many times before showing an error (offline never counts). */
const MAX_CONNECT_FAILURES = 3;

function quality(value: string): PeerQuality {
  return value === 'excellent' || value === 'good' || value === 'poor' || value === 'lost'
    ? value
    : 'unknown';
}

function firstPublication(
  pubs: Iterable<RemoteTrackPublication>,
  preferred: Track.Source[],
): RemoteTrackPublication | undefined {
  const all = [...pubs];
  for (const source of preferred) {
    const hit = all.find((p) => p.source === source);
    if (hit) return hit;
  }
  // The portal kiosk publishes a canvas stream whose source may be "unknown".
  return all[0];
}

function remotePeer(p: RemoteParticipant): RemotePeer {
  const video = firstPublication(p.videoTrackPublications.values(), [
    Track.Source.Camera,
    Track.Source.ScreenShare,
  ]);
  const audio = firstPublication(p.audioTrackPublications.values(), [Track.Source.Microphone]);
  const videoLive = Boolean(video && !video.isMuted);
  return {
    identity: p.identity,
    name: p.name || p.identity,
    videoTrack:
      videoLive && video?.isSubscribed ? (video.videoTrack as RemoteVideoTrack | undefined) : undefined,
    audioTrack: audio?.isSubscribed ? (audio.audioTrack as RemoteAudioTrack | undefined) : undefined,
    hasVideo: videoLive,
    micMuted: !audio || audio.isMuted,
    speaking: p.isSpeaking,
    connectionQuality: quality(p.connectionQuality),
  };
}

function snapshotOf(room: Room): Snapshot {
  const me = room.localParticipant;
  const camEnabled = me.isCameraEnabled;
  return {
    remote: [...room.remoteParticipants.values()].map(remotePeer),
    local: {
      videoTrack: camEnabled ? me.getTrackPublication(Track.Source.Camera)?.videoTrack : undefined,
      micEnabled: me.isMicrophoneEnabled,
      camEnabled,
      facing: cameraFacing(room),
      connectionQuality: quality(me.connectionQuality),
    },
  };
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function useLiveRoom(options: UseLiveRoomOptions): LiveRoom {
  const roomName = options.room || null;
  const enabled = options.enabled;
  const publish = options.publish || null;
  const canPublish = publish !== null;
  const wantAudio = publish?.audio ?? false;
  const wantVideo = publish?.video ?? false;
  const name = options.name;
  const filter = options.subscribe;
  const filterKey = `${filter?.identityPrefix ?? ''}|${filter?.audio === false ? 0 : 1}`;
  /** False for the first seconds of a room: start on the lowest layer and step up. */
  const [ramped, setRamped] = useState(false);

  const link = useLink((s) => s.status);

  const [conn, setConn] = useState<LiveRoomState>('idle');
  const [failure, setFailure] = useState<{ code: RtcErrorCode; message: string } | null>(null);
  const [mediaError, setMediaError] = useState<RtcErrorCode | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [room, setRoom] = useState<Room | null>(null);
  const [attempt, setAttempt] = useState(0);

  // "Stopped" and "load video anyway" are remembered per session key, so they
  // reset by themselves when the caller switches room or toggles `enabled`.
  const sessionKey = `${roomName ?? ''}|${enabled ? 1 : 0}`;
  const [stoppedFor, setStoppedFor] = useState<string | null>(null);
  const [forcedFor, setForcedFor] = useState<string | null>(null);
  const stopped = stoppedFor === sessionKey;
  const force = forcedFor === sessionKey;
  /** The link (or the user's "load anyway") lets camera frames go out. */
  const videoAllowed = publishPlanFor(link, force).video;

  const roomRef = useRef<Room | null>(null);
  const failures = useRef(0);
  const everConnected = useRef(false);
  // Latest values for event handlers that outlive a render.
  const latest = useRef({ link, force, name, filter, ramped });
  useEffect(() => {
    latest.current = { link, force, name, filter, ramped };
  });
  const plan = () => subscribePlanFor(latest.current.link, latest.current.force, latest.current.ramped);

  const resync = useCallback(() => {
    const r = roomRef.current;
    if (r) setSnapshot(snapshotOf(r));
  }, []);

  // ── connection lifecycle ──
  useEffect(() => {
    if (!enabled || !roomName || stopped) {
      setConn('idle');
      setFailure(null);
      failures.current = 0;
      everConnected.current = false;
      return;
    }

    const abort = new AbortController();
    let live: Room | null = null;
    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let syncQueued = false;
    let stopMeter: (() => void) | null = null;

    const sync = () => {
      if (syncQueued) return;
      syncQueued = true;
      // Several room events land in one tick; one render is enough.
      queueMicrotask(() => {
        syncQueued = false;
        if (!disposed && live) setSnapshot(snapshotOf(live));
      });
    };
    const resubscribe = () => {
      if (disposed || !live) return;
      applySubscribePlan(live, plan(), latest.current.filter);
      sync();
    };
    const scheduleRetry = () => {
      const delay = reconnectDelayMs(failures.current);
      failures.current += 1;
      retryTimer = setTimeout(() => setAttempt((n) => n + 1), delay);
    };
    const onConnectionState = (state: ConnectionState) => {
      if (disposed) return;
      if (state === ConnectionState.Reconnecting) setConn('reconnecting');
      else if (state === ConnectionState.Connected) setConn('connected');
    };
    const onReconnected = () => {
      if (disposed || !live) return;
      setConn('connected');
      resubscribe();
      const plan = publishPlanFor(latest.current.link, latest.current.force);
      void applyPublishPlan(live, plan).catch(() => undefined);
    };
    const onDisconnected = (reason?: DisconnectReason) => {
      if (disposed || reason === DisconnectReason.CLIENT_INITIATED) return;
      setSnapshot(EMPTY);
      if (
        reason === DisconnectReason.DUPLICATE_IDENTITY ||
        reason === DisconnectReason.PARTICIPANT_REMOVED
      ) {
        // Retrying would kick the other session straight back out.
        setFailure({ code: 'taken', message: 'Joined from another screen or device' });
        setConn('error');
        return;
      }
      setConn('reconnecting');
      scheduleRetry();
    };

    const structural = [
      RoomEvent.ParticipantConnected,
      RoomEvent.TrackPublished,
    ] as const;
    const cosmetic = [
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackUnpublished,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.TrackSubscriptionStatusChanged,
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.ActiveSpeakersChanged,
      RoomEvent.ConnectionQualityChanged,
      RoomEvent.ParticipantNameChanged,
    ] as const;

    setFailure(null);
    setConn(everConnected.current ? 'reconnecting' : 'connecting');

    connectRoom({
      room: roomName,
      canPublish,
      name: latest.current.name,
      autoSubscribe: false,
      signal: abort.signal,
    })
      .then((r) => {
        if (disposed) {
          void stopAll(r);
          return;
        }
        live = r;
        roomRef.current = r;
        stopMeter = meterRoom(r);
        failures.current = 0;
        everConnected.current = true;

        for (const ev of structural) r.on(ev, resubscribe);
        for (const ev of cosmetic) r.on(ev, sync);
        r.on(RoomEvent.ConnectionStateChanged, onConnectionState);
        r.on(RoomEvent.Reconnected, onReconnected);
        r.on(RoomEvent.Disconnected, onDisconnected);

        applySubscribePlan(r, plan(), latest.current.filter);
        setSnapshot(snapshotOf(r));
        setRoom(r);
        setConn('connected');
      })
      .catch((err: unknown) => {
        if (disposed || isAbort(err)) return;
        const code = rtcErrorCode(err);
        if (code === 'not_configured') {
          setConn('not_configured');
          return;
        }
        const offline =
          code === 'offline' ||
          latest.current.link === 'offline' ||
          (typeof navigator !== 'undefined' && navigator.onLine === false);
        if (offline || failures.current < MAX_CONNECT_FAILURES - 1) {
          setConn(everConnected.current || offline ? 'reconnecting' : 'connecting');
          scheduleRetry();
        } else {
          setFailure({ code, message: messageOf(err) });
          setConn('error');
        }
      });

    return () => {
      disposed = true;
      abort.abort();
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      stopMeter?.();
      // Handlers are guarded by `disposed`, so the room can just be torn down.
      if (live) void stopAll(live);
      if (roomRef.current === live) roomRef.current = null;
      setRoom(null);
      setSnapshot(EMPTY);
      setMediaError(null);
    };
  }, [roomName, enabled, canPublish, stopped, attempt]);

  // Each new room starts on the lowest layer, then steps up.
  useEffect(() => {
    setRamped(false);
    if (!room) return;
    const timer = setTimeout(() => setRamped(true), SUBSCRIBE_RAMP_MS);
    return () => clearTimeout(timer);
  }, [room]);

  // ── follow the link, the "load anyway" override and what is on screen ──
  useEffect(() => {
    if (!room) return;
    applySubscribePlan(room, subscribePlanFor(link, force, ramped), latest.current.filter);
    void applyPublishPlan(room, publishPlanFor(link, force)).catch(() => undefined);
  }, [room, link, force, ramped, filterKey]);

  // A link that comes back is the best moment to retry a failed connect.
  const prevLink = useRef(link);
  useEffect(() => {
    const was = prevLink.current;
    prevLink.current = link;
    if (was === 'offline' && link !== 'offline' && conn === 'error') {
      failures.current = 0;
      setAttempt((n) => n + 1);
    }
  }, [link, conn]);

  // ── publish what the caller asked for ──
  useEffect(() => {
    if (!room || !canPublish) return;
    let cancelled = false;
    const run = async () => {
      let problem: RtcErrorCode | null = null;
      try {
        await setMicEnabled(room, wantAudio);
      } catch (err) {
        problem = rtcErrorCode(err);
      }
      try {
        // On a weak link the camera is not even captured unless the user forces video.
        const plan = publishPlanFor(latest.current.link, latest.current.force);
        await setCameraEnabled(room, wantVideo && plan.video);
        await applyPublishPlan(room, plan);
      } catch (err) {
        problem = problem ?? rtcErrorCode(err);
      }
      if (cancelled) return;
      setMediaError(problem);
      resync();
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [room, canPublish, wantAudio, wantVideo, resync, videoAllowed]);

  // ── actions ──
  const setMic = useCallback(
    async (on: boolean) => {
      const r = roomRef.current;
      if (!r) return;
      try {
        await setMicEnabled(r, on);
        setMediaError(null);
      } catch (err) {
        setMediaError(rtcErrorCode(err));
      }
      resync();
    },
    [resync],
  );

  const setCam = useCallback(
    async (on: boolean) => {
      const r = roomRef.current;
      if (!r) return;
      try {
        await setCameraEnabled(r, on);
        await applyPublishPlan(r, publishPlanFor(latest.current.link, latest.current.force));
        setMediaError(null);
      } catch (err) {
        setMediaError(rtcErrorCode(err));
      }
      resync();
    },
    [resync],
  );

  const flip = useCallback(async () => {
    const r = roomRef.current;
    if (!r) return;
    try {
      await flipCamera(r);
    } catch (err) {
      setMediaError(rtcErrorCode(err));
    }
    resync();
  }, [resync]);

  const disconnect = useCallback(() => setStoppedFor(sessionKey), [sessionKey]);
  const loadVideo = useCallback(() => setForcedFor(sessionKey), [sessionKey]);
  const retry = useCallback(() => {
    failures.current = 0;
    setStoppedFor(null);
    setAttempt((n) => n + 1);
  }, []);

  const state: LiveRoomState =
    link === 'offline' && (conn === 'connecting' || conn === 'connected') ? 'reconnecting' : conn;

  return {
    state,
    error: failure?.message ?? null,
    errorCode: failure?.code ?? null,
    mediaError,
    remote: snapshot.remote,
    local: snapshot.local,
    videoPaused: link === 'weak' && !force,
    setMic,
    setCam,
    flip,
    disconnect,
    loadVideo,
    retry,
  };
}
