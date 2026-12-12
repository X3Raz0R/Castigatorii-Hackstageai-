/**
 * `@/lib/rtc` — the only place the app talks to LiveKit.
 *
 *   <LiveView room={rooms.stagePov(stageId, povId)} label="Front of house" />
 *
 *   const live = useLiveRoom({ room, publish: { audio: true, video }, enabled });
 *   <VideoTile track={live.remote[0]?.videoTrack} />
 *   <VideoTile track={live.local.videoTrack} mirror={live.local.facing === 'user'} />
 *   <RoomAudio peers={live.remote} />
 */
export { LiveView } from './LiveView';
export type { LiveViewProps } from './LiveView';
export { VideoTile } from './VideoTile';
export type { VideoTileProps } from './VideoTile';
export { AudioSink, RoomAudio } from './AudioSink';
export type { AudioSinkProps, RoomAudioProps } from './AudioSink';
export { useLiveRoom } from './useLiveRoom';
export type {
  LiveRoom,
  LiveRoomState,
  LocalPeer,
  PeerQuality,
  RemotePeer,
  UseLiveRoomOptions,
} from './useLiveRoom';
export { liveViewState } from './viewState';
export type { LiveViewState } from './viewState';
export { parseIdentity, pickPublisher, userIdOf } from './identity';
export type { ParsedIdentity } from './identity';
export {
  PUBLISH_AUDIO_BITRATE,
  PUBLISH_VIDEO,
  PUBLISH_VIDEO_LOW,
  publishPlanFor,
  reconnectDelayMs,
  subscribePlanFor,
  videoPausedFor,
} from './presets';
export type { PublishPlan, QualityLevel, SubscribeFilter, SubscribePlan } from './presets';
export {
  applyPublishPlan,
  applySubscribePlan,
  cameraFacing,
  connectRoom,
  flipCamera,
  isNotConfigured,
  publishCamera,
  publishMic,
  rtcErrorCode,
  setCameraEnabled,
  setMicEnabled,
  setVideoQuality,
  stopAll,
} from './room';
export type { CameraFacing, ConnectRoomOptions, RtcErrorCode } from './room';
