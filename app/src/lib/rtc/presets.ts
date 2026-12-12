/**
 * Media presets and link-driven plans. Pure numbers and decisions — no
 * livekit imports — so the "works on one bar" rules are unit-tested.
 */
import type { LinkStatus } from '@shared/contracts';

export interface VideoLayer {
  width: number;
  height: number;
  maxBitrate: number;
  maxFramerate: number;
}

/** Primary camera layer: 360p / 15 fps capped at ~250 kbps. */
export const PUBLISH_VIDEO: VideoLayer = {
  width: 640,
  height: 360,
  maxBitrate: 250_000,
  maxFramerate: 15,
};

/** The simulcast layer weak viewers land on: 180p at ~80 kbps. */
export const PUBLISH_VIDEO_LOW: VideoLayer = {
  width: 320,
  height: 180,
  maxBitrate: 80_000,
  maxFramerate: 15,
};

/** Opus mono speech; DTX + RED are switched on next to it in room.ts. */
export const PUBLISH_AUDIO_BITRATE = 24_000;

export type QualityLevel = 'low' | 'medium' | 'high';

export interface SubscribePlan {
  /** Subscribe to remote video at all. Audio is always subscribed. */
  video: boolean;
  /** Highest simulcast layer to ask the server for. */
  quality: QualityLevel;
}

/** How long a fresh subscription stays on the lowest layer before stepping up. */
export const SUBSCRIBE_RAMP_MS = 4_000;

/**
 * What to pull down for a given link. `force` is the user tapping
 * "load anyway" on a weak link: video comes back, but only the lowest layer.
 * `ramped` false (just joined) starts an online viewer on the lowest layer too;
 * it steps up after SUBSCRIBE_RAMP_MS. Adaptive stream still caps by tile size.
 */
export function subscribePlanFor(link: LinkStatus, force = false, ramped = true): SubscribePlan {
  if (link === 'online') return { video: true, quality: ramped ? 'high' : 'low' };
  if (link === 'weak') return { video: force, quality: 'low' };
  // Offline: nothing can flow anyway; keep the cheapest plan for the moment the link returns.
  return { video: false, quality: 'low' };
}

export interface PublishPlan {
  /** Send camera frames upstream (the mic keeps going regardless). */
  video: boolean;
  /** Highest simulcast layer to encode and send. */
  quality: QualityLevel;
}

/** Calls fall back to audio on a weak link unless the user forces video. */
export function publishPlanFor(link: LinkStatus, force = false): PublishPlan {
  if (link === 'online') return { video: true, quality: 'high' };
  if (link === 'weak') return { video: force, quality: 'low' };
  return { video: false, quality: 'low' };
}

/** True when video is being held back because of the link, not by the user. */
export function videoPausedFor(link: LinkStatus, force = false): boolean {
  return !subscribePlanFor(link, force).video;
}

const RECONNECT_STEPS_MS = [300, 1_000, 2_000, 4_000];
export const RECONNECT_MAX_DELAY_MS = 8_000;

/**
 * Backoff for reconnect attempts. Never gives up: a festival link can vanish
 * for minutes and the room should come back by itself when it returns.
 */
export function reconnectDelayMs(retryCount: number, random: () => number = Math.random): number {
  const i = Math.max(0, Math.floor(retryCount));
  const base = i < RECONNECT_STEPS_MS.length ? RECONNECT_STEPS_MS[i] : RECONNECT_MAX_DELAY_MS;
  // ±20 % jitter: viewers who dropped together must not rejoin in lockstep.
  return Math.round(base * (0.8 + 0.4 * random()));
}

/** Which remote tracks a viewer actually needs. Omitted fields mean "everything". */
export interface SubscribeFilter {
  /** Only participants whose identity starts with this (the one publisher a LiveView shows). */
  identityPrefix?: string;
  /** False: do not download audio (a silent thumbnail). */
  audio?: boolean;
}

/** Whether a remote track of this participant/kind should be subscribed under `filter`. */
export function wantsTrack(
  identity: string,
  kind: 'audio' | 'video',
  plan: SubscribePlan,
  filter?: SubscribeFilter,
): boolean {
  if (filter?.identityPrefix && !identity.startsWith(filter.identityPrefix)) return false;
  if (kind === 'audio') return filter?.audio !== false;
  return plan.video;
}
