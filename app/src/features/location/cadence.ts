/**
 * Pure rules of the location feature: when a fix is worth publishing, which
 * heading to trust, and how a raw platform reading becomes a `LocationFix`.
 * No platform access here, so all of it is unit-tested.
 */
import {
  LOCATION_INTERVAL_BACKGROUND_MS,
  LOCATION_INTERVAL_IDLE_MS,
  LOCATION_INTERVAL_MOVING_MS,
} from '@shared/contracts';
import type { LocationFix, UserId } from '@shared/contracts';
import { haversine } from '@/lib/geo';

/** A position as the platform reported it, before it becomes a contract `LocationFix`. */
export interface RawFix {
  lat: number;
  lng: number;
  /** Horizontal accuracy in metres. */
  acc: number;
  /** Compass or course reported with the position, degrees clockwise from north. */
  heading?: number;
  /** Metres per second. */
  speed?: number;
  /** Unix ms the position was measured. */
  ts: number;
  /** `fg` = the open app's watcher, `bg` = the foreground-service watcher. */
  source: 'fg' | 'bg';
}

export type PublishMode = 'foreground' | 'background';

/** "Moving" starts at about 5 m … */
export const MOVE_THRESHOLD_M = 5;
/** … but GPS jitter grows with the error radius, so a noisy fix must move further to count. */
const MOVE_ACCURACY_FACTOR = 0.5;
const MOVE_THRESHOLD_MAX_M = 20;
/** Fixes arrive on a ~1 s grid; without slack a 5 s cadence would become 6 s. */
const SLACK_MS = 300;

export function moveThreshold(acc: number): number {
  const noise = Number.isFinite(acc) ? acc * MOVE_ACCURACY_FACTOR : MOVE_THRESHOLD_MAX_M;
  return Math.max(MOVE_THRESHOLD_M, Math.min(MOVE_THRESHOLD_MAX_M, noise));
}

type Point = Pick<LocationFix, 'lat' | 'lng'>;

export function distanceM(a: Point, b: Point): number {
  return haversine([a.lng, a.lat], [b.lng, b.lat]);
}

export function hasMoved(from: Point, to: Point, acc: number): boolean {
  return distanceM(from, to) > moveThreshold(acc);
}

export function intervalFor(mode: PublishMode, moving: boolean): number {
  if (mode === 'background') return LOCATION_INTERVAL_BACKGROUND_MS;
  return moving ? LOCATION_INTERVAL_MOVING_MS : LOCATION_INTERVAL_IDLE_MS;
}

export interface Cadence {
  /** True when `fix` should go out now. Does not record anything. */
  due(now: number, mode: PublishMode, fix: Point & Pick<LocationFix, 'acc'>): boolean;
  /** Record that `fix` was published at `now`. */
  mark(now: number, fix: Point): void;
  /** Forget the last publish, so the next fix goes out immediately. */
  reset(): void;
}

/**
 * The contract cadence: every 5 s while the position changes, every 20 s as a
 * heartbeat while standing still, every 60 s from the background.
 */
export function createCadence(): Cadence {
  let lastAt: number | null = null;
  let last: Point | null = null;
  return {
    due(now, mode, fix) {
      if (lastAt === null || last === null) return true;
      const moving = hasMoved(last, fix, fix.acc);
      return now - lastAt >= intervalFor(mode, moving) - SLACK_MS;
    },
    mark(now, fix) {
      lastAt = now;
      last = { lat: fix.lat, lng: fix.lng };
    },
    reset() {
      lastAt = null;
      last = null;
    },
  };
}

// ───────────────────────────── validity ──────────────────────────────

export function isValidRaw(raw: RawFix): boolean {
  return (
    Number.isFinite(raw.lat) &&
    Number.isFinite(raw.lng) &&
    Math.abs(raw.lat) <= 90 &&
    Math.abs(raw.lng) <= 180 &&
    // "Null Island" is what a broken provider reports, never a festival.
    !(raw.lat === 0 && raw.lng === 0)
  );
}

/** While the GPS warms up, a cell-tower guess can be a kilometre off. */
export const WARMUP_MS = 12_000;
export const WARMUP_MAX_ACC_M = 100;
/** Good enough to pin the hackstage venue to. */
export const ANCHOR_MAX_ACC_M = 60;

/**
 * Coarse fixes are dropped during the first seconds of tracking so the map does
 * not open in the wrong neighbourhood; afterwards anything is better than nothing.
 */
export function acceptDuringWarmup(raw: RawFix, startedAt: number, now: number): boolean {
  if (now - startedAt >= WARMUP_MS) return true;
  return raw.acc <= WARMUP_MAX_ACC_M;
}

// ───────────────────────────── heading ───────────────────────────────

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Smallest absolute difference between two bearings, 0–180. */
export function angleDiff(a: number, b: number): number {
  const d = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return d > 180 ? 360 - d : d;
}

export interface OrientationReading {
  alpha: number | null;
  absolute?: boolean;
  /** Safari only: already a compass heading. */
  webkitCompassHeading?: number;
}

/**
 * Compass heading from a DeviceOrientation event, or undefined when the event
 * is not referenced to north (relative `deviceorientation` on Android).
 * `screenAngle` is `screen.orientation.angle`.
 */
export function headingFromOrientation(e: OrientationReading, screenAngle = 0): number | undefined {
  if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
    return normalizeDeg(e.webkitCompassHeading + screenAngle);
  }
  if (e.absolute !== true || e.alpha === null || !Number.isFinite(e.alpha)) return undefined;
  // alpha grows counter-clockwise; a compass grows clockwise.
  return normalizeDeg(360 - e.alpha + screenAngle);
}

const COMPASS_FRESH_MS = 3_000;
/** Below walking pace a GPS course is noise. */
const COURSE_MIN_SPEED_MPS = 0.7;

export interface HeadingInputs {
  now: number;
  compass?: number;
  compassAt?: number;
  /** Heading that came with the position. */
  gps?: number;
  speed?: number;
  /** True when the position plugin already fuses the compass (Capacitor Geolocation on Android). */
  gpsIsCompass?: boolean;
}

/** The live compass wins; a GPS course only counts while actually walking. */
export function pickHeading(input: HeadingInputs): number | undefined {
  const { now, compass, compassAt, gps, speed, gpsIsCompass } = input;
  if (compass !== undefined && compassAt !== undefined && now - compassAt <= COMPASS_FRESH_MS) {
    return normalizeDeg(compass);
  }
  if (gps === undefined || !Number.isFinite(gps) || gps < 0) return undefined;
  if (gpsIsCompass || (speed !== undefined && speed >= COURSE_MIN_SPEED_MPS)) return normalizeDeg(gps);
  return undefined;
}

// ─────────────────────────────── fix ─────────────────────────────────

export interface FixExtras {
  now: number;
  heading?: number;
  /** 0–100. */
  battery?: number;
}

export function toFix(userId: UserId, raw: RawFix, extras: FixExtras): LocationFix {
  const fix: LocationFix = {
    userId,
    lat: raw.lat,
    lng: raw.lng,
    acc: Number.isFinite(raw.acc) && raw.acc >= 0 ? Math.round(raw.acc * 10) / 10 : 255,
    // A GPS clock ahead of the phone's would make the fix look newer than "now" to friends.
    ts: Number.isFinite(raw.ts) && raw.ts > 0 ? Math.min(Math.round(raw.ts), extras.now) : extras.now,
  };
  if (extras.heading !== undefined && Number.isFinite(extras.heading)) {
    fix.heading = Math.round(normalizeDeg(extras.heading));
  }
  if (extras.battery !== undefined && Number.isFinite(extras.battery)) {
    fix.battery = Math.max(0, Math.min(100, Math.round(extras.battery)));
  }
  return fix;
}
