/** Call timer and end-of-call numbers. Pure. */
import { PUBLISH_AUDIO_BITRATE, PUBLISH_VIDEO } from '@/lib/rtc/presets';
import type { ActiveCall } from './machine';

/** "0:07", "12:34", "1:02:03". */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Talk time: from going live until the end (or `now` while it runs). 0 if it never connected. */
export function talkTimeMs(call: Pick<ActiveCall, 'liveAt' | 'endedAt'>, now: number): number {
  if (call.liveAt === undefined) return 0;
  return Math.max(0, (call.endedAt ?? now) - call.liveAt);
}

/** Seconds during which each kind of media was actually flowing. */
export interface MediaSeconds {
  /** Connected to the room (audio both ways). */
  audio: number;
  /** My camera was being sent. */
  videoUp: number;
  /** The other side's video was being received. */
  videoDown: number;
}

export const NO_MEDIA: MediaSeconds = { audio: 0, videoUp: 0, videoDown: 0 };

/** Opus at the publish cap plus RTP/UDP headers; RED and DTX roughly cancel out. */
const AUDIO_BPS_PER_DIRECTION = PUBLISH_AUDIO_BITRATE + 8_000;
/** Simulcast and congestion control rarely sit at the cap for a whole call. */
const VIDEO_BPS_PER_DIRECTION = PUBLISH_VIDEO.maxBitrate * 0.8;

/**
 * Rough media cost of a call from our own bitrate caps. LiveKit's real byte
 * counters are not exposed through `useLiveRoom`, so the UI labels this "≈".
 */
export function estimateMediaBytes(seconds: MediaSeconds): number {
  const audio = Math.max(0, seconds.audio) * 2 * AUDIO_BPS_PER_DIRECTION;
  const video = (Math.max(0, seconds.videoUp) + Math.max(0, seconds.videoDown)) * VIDEO_BPS_PER_DIRECTION;
  return Math.round((audio + video) / 8);
}
