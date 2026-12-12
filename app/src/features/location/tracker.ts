/**
 * The location engine. One instance per signed-in user, started and stopped by
 * `LocationHost`.
 *
 *  - Every accepted position goes to `useFriends.setMyFix` (the map's "me" dot).
 *  - Positions are published through `backend.publishLocation` at the contract
 *    cadence: 5 s while moving, 20 s standing still, 60 s from the background
 *    (flagged `background: true`). Nothing is published while invisible.
 *  - On Android a foreground service keeps positions coming when the app is not
 *    on screen. It is started while the app is visible (Android forbids
 *    starting it from the background) and runs for as long as sharing is on,
 *    which is why its notification is always there.
 */
import { LOCATION_INTERVAL_BACKGROUND_MS, LOCATION_INTERVAL_IDLE_MS } from '@shared/contracts';
import type { LngLat, LocationFix, UserId } from '@shared/contracts';
import { getHackstageAnchor, maybeAnchorHackstage, setHackstageAnchor } from '@/data';
import { backend } from '@/lib/backend';
import { getStrings } from '@/lib/i18n';
import { isNative } from '@/lib/platform';
import { readJson, writeJson } from '@/lib/storage';
import { useFriends } from '@/state/friends';
import { useSession } from '@/state/session';
import {
  ANCHOR_MAX_ACC_M,
  WARMUP_MS,
  acceptDuringWarmup,
  angleDiff,
  createCadence,
  isValidRaw,
  pickHeading,
  toFix,
} from './cadence';
import type { RawFix } from './cadence';
import {
  checkPermission,
  classifyError,
  currentPosition,
  ensureNotificationPermission,
  isAppActive,
  openAppSettings,
  requestPermission,
  watchAppActive,
  watchBackground,
  watchBattery,
  watchForeground,
  watchHeading,
} from './sources';
import type { Permission, SourceErrorKind, Stop } from './sources';
import { useLocationStatus } from './status';
import { strings } from './strings';

export interface Tracker {
  stop(): void;
  /**
   * The user tapped the prompt: ask for permission, offer to switch Location on,
   * or open the app settings, whichever the current state calls for.
   * Resolves to false when the settings page could not be opened.
   */
  request(): Promise<boolean>;
}

const ASKED_KEY = 'nibi:location:asked';
const TICK_MS = 1000;
/** No position for this long while open: ask for one (browsers stay silent when nothing moves). */
const REFRESH_AFTER_MS = LOCATION_INTERVAL_IDLE_MS;
/** In the background the service reports every second; the WebView only needs a trickle. */
const BACKGROUND_INGEST_MS = 5000;
/** Background, standing still: how often the low-power heartbeat asks for a fix. */
const BACKGROUND_HEARTBEAT_MS = LOCATION_INTERVAL_BACKGROUND_MS;
/** The service's fixes are ignored while the open app's watcher is alive. */
const FOREGROUND_QUIET_MS = 5000;
/** Compass-only updates of the "me" arrow: at most 4 a second and only for a visible turn. */
const HEADING_PUSH_MS = 250;
const HEADING_PUSH_DEG = 5;

// Browsers get asked once per page load; a refused prompt must not come back on every resume.
let webAsked = false;

function hasAsked(): boolean {
  return isNative ? readJson<boolean>(ASKED_KEY, false) === true : webAsked;
}

function markAsked(): void {
  if (isNative) writeJson(ASKED_KEY, true);
  else webAsked = true;
}

export function startTracker(userId: UserId): Tracker {
  const setStatus = useLocationStatus.setState;
  const cadence = createCadence();
  const stops: Stop[] = [];

  let disposed = false;
  let active = isAppActive();
  let stopFg: Stop | null = null;
  let stopBg: Stop | null = null;
  let bgStarting = false;
  let evaluating = false;
  let refreshing = false;

  let startedAt = 0;
  let granted = false;
  let lastRaw: RawFix | null = null;
  /** A coarse fix set aside during warm-up; used if nothing better turns up. */
  let held: RawFix | null = null;
  let lastRawAt = 0;
  let lastFgAt = 0;
  let lastRefreshAt = 0;
  let lastFix: LocationFix | null = null;
  /** `ts` of the last fix that went out; a heartbeat needs a newer measurement, not a repeat. */
  let publishedTs = 0;

  let compass: number | undefined;
  let compassAt: number | undefined;
  let lastHeadingPush = 0;
  let battery: number | undefined;

  // boot.ts pins the hackstage venue to the very first fix, whatever its quality.
  // If this session did that pinning, the first precise fix may correct it once.
  let anchorOpen = getHackstageAnchor() === null;
  let anchorAcc = Number.POSITIVE_INFINITY;

  // ───────────────────────────── publishing ───────────────────────────

  function publish(now: number): void {
    if (!lastFix || lastFix.ts <= publishedTs) return;
    if (useSession.getState().invisible) return;
    const mode = active ? 'foreground' : 'background';
    if (!cadence.due(now, mode, lastFix)) return;
    const fix: LocationFix = mode === 'background' ? { ...lastFix, background: true } : lastFix;
    try {
      backend.publishLocation(fix);
    } catch (err) {
      console.warn('[nibi] publishLocation failed', err);
    }
    cadence.mark(now, lastFix);
    publishedTs = lastFix.ts;
  }

  function rebuild(now: number): void {
    if (!lastRaw) return;
    const heading =
      pickHeading({
        now,
        compass,
        compassAt,
        gps: lastRaw.heading,
        speed: lastRaw.speed,
        // On Android the Capacitor watcher already reports the compass, not the course.
        gpsIsCompass: isNative && lastRaw.source === 'fg',
        // Standing still without a compass: keep pointing where we last pointed.
      }) ?? lastFix?.heading;
    lastFix = toFix(userId, lastRaw, { now, heading, battery });
    useFriends.getState().setMyFix(lastFix);
  }

  function anchor(raw: RawFix): void {
    const position: LngLat = [raw.lng, raw.lat];
    if (!anchorOpen) {
      maybeAnchorHackstage(position);
      return;
    }
    if (raw.acc <= ANCHOR_MAX_ACC_M) {
      if (anchorAcc > ANCHOR_MAX_ACC_M) setHackstageAnchor(position);
      anchorOpen = false;
    } else if (anchorAcc === Number.POSITIVE_INFINITY) {
      maybeAnchorHackstage(position);
      anchorAcc = raw.acc;
    }
  }

  function ingest(raw: RawFix): void {
    if (disposed || !isValidRaw(raw)) return;
    const now = Date.now();
    if (raw.source === 'fg') lastFgAt = now;
    // Only phones warm up; a laptop's Wi-Fi position is coarse and will not get better.
    if (isNative && !acceptDuringWarmup(raw, startedAt, now)) {
      held = raw;
      return;
    }
    if (!active) {
      if (now - lastRawAt < BACKGROUND_INGEST_MS) return;
    } else if (raw.source === 'bg' && now - lastFgAt < FOREGROUND_QUIET_MS) {
      return;
    }
    // Two providers interleave; never step back in time.
    if (lastRaw && raw.ts < lastRaw.ts) return;
    lastRaw = raw;
    lastRawAt = now;
    held = null;
    // A position is the proof of permission (the browser path has no other signal).
    if (useLocationStatus.getState().permission !== 'granted') setStatus({ permission: 'granted' });
    rebuild(now);
    anchor(raw);
    publish(now);
  }

  // ───────────────────────────── watchers ─────────────────────────────

  function onSourceError(kind: SourceErrorKind): void {
    // Timeouts and "no satellites" fix themselves; a lost permission needs the prompt.
    if (kind !== 'unavailable') void evaluate(false);
  }

  async function startBackground(): Promise<void> {
    if (bgStarting) return;
    bgStarting = true;
    try {
      await ensureNotificationPermission();
      if (disposed || stopBg || !wantBackground()) return;
      const t = getStrings(strings);
      stopBg = watchBackground({ title: t.noticeTitle, message: t.noticeMessage }, ingest, onSourceError);
      setStatus({ background: true });
    } finally {
      bgStarting = false;
    }
  }

  function wantBackground(): boolean {
    // Based on permission, not on the foreground watcher: that one stops whenever the app leaves the screen.
    return isNative && granted && !useSession.getState().invisible;
  }

  function syncBackground(): void {
    if (wantBackground()) {
      // Android only lets a location service start while the app is visible.
      if (!stopBg && active) void startBackground();
    } else if (stopBg) {
      stopBg();
      stopBg = null;
      setStatus({ background: false });
    }
  }

  function startWatchers(): void {
    if (disposed) return;
    // The high-accuracy watcher runs only while the app is on screen.
    if (!stopFg && active) {
      // Warm-up applies to the first start only, not to every return to the app.
      if (startedAt === 0) startedAt = Date.now();
      stopFg = watchForeground(ingest, onSourceError);
    }
    setStatus({ tracking: true });
    syncBackground();
  }

  function stopWatchers(): void {
    stopFg?.();
    stopFg = null;
    stopBg?.();
    stopBg = null;
    setStatus({ tracking: false, background: false });
  }

  function apply(permission: Permission): void {
    granted = permission === 'granted';
    setStatus({ permission });
    if (permission === 'granted') startWatchers();
    else stopWatchers();
  }

  /** Reads the permission and brings the watchers in line with it. */
  async function evaluate(mayAsk: boolean): Promise<void> {
    if (evaluating) return;
    evaluating = true;
    try {
      let permission = await checkPermission();
      if (disposed) return;
      if (permission === 'prompt' && mayAsk && !hasAsked()) {
        markAsked();
        if (!isNative) {
          // The browser asks when the watcher starts; its answer arrives as a fix or an error.
          startWatchers();
          return;
        }
        permission = await requestPermission();
        if (disposed) return;
      }
      apply(permission);
    } finally {
      evaluating = false;
    }
  }

  async function request(): Promise<boolean> {
    if (disposed || useLocationStatus.getState().busy) return true;
    setStatus({ busy: true });
    try {
      const { permission } = useLocationStatus.getState();
      if (permission === 'disabled') {
        try {
          // Asking for a position makes Android offer to switch Location on.
          ingest(await currentPosition());
        } catch {
          // refused, or still warming up; the check below decides what to show
        }
        await evaluate(false);
        return true;
      }
      if (permission === 'denied' && isNative) {
        // Android no longer shows its dialog; only the settings page can change it.
        // Coming back fires `resume`, which re-evaluates.
        return await openAppSettings();
      }
      markAsked();
      const next = await requestPermission();
      if (!disposed) apply(next);
      return true;
    } catch (err) {
      console.warn('[nibi] location request failed', classifyError(err), err);
      return true;
    } finally {
      setStatus({ busy: false });
    }
  }

  // ───────────────────────────── upkeep ───────────────────────────────

  function refresh(now: number): void {
    refreshing = true;
    lastRefreshAt = now;
    currentPosition()
      .then(ingest)
      .catch((err: unknown) => onSourceError(classifyError(err)))
      .finally(() => {
        refreshing = false;
      });
  }

  /** Background only: one cheap fix a minute while standing still, since the watcher reports movement only. */
  function heartbeat(now: number): void {
    if (!stopBg || refreshing || useSession.getState().invisible) return;
    if (now - lastRawAt < BACKGROUND_HEARTBEAT_MS || now - lastRefreshAt < BACKGROUND_HEARTBEAT_MS) return;
    refreshing = true;
    lastRefreshAt = now;
    currentPosition({ lowPower: true })
      .then(ingest)
      .catch(() => {})
      .finally(() => {
        refreshing = false;
      });
  }

  function tick(): void {
    if (disposed) return;
    const now = Date.now();
    if (!active) {
      heartbeat(now);
      return;
    }
    if (held && !lastRaw && now - startedAt >= WARMUP_MS) {
      const coarse = held;
      held = null;
      ingest(coarse);
    }
    // A fix that arrived between two publish slots goes out when its slot comes.
    publish(now);
    if (
      stopFg &&
      !refreshing &&
      now - Math.max(lastRawAt, startedAt) > REFRESH_AFTER_MS &&
      now - lastRefreshAt > REFRESH_AFTER_MS
    ) {
      refresh(now);
    }
  }

  function onActive(next: boolean): void {
    if (disposed || next === active) return;
    active = next;
    if (!next) {
      // Off screen: no foreground GPS. The background service (if allowed and
      // not invisible) keeps positions coming; otherwise nothing runs at all.
      stopFg?.();
      stopFg = null;
      return;
    }
    // Back on screen: the user may have changed the permission in Settings meanwhile.
    void evaluate(false).then(() => {
      if (disposed) return;
      if (granted) startWatchers();
      syncBackground();
      tick();
    });
  }

  function onHeading(deg: number): void {
    const now = Date.now();
    compass = deg;
    compassAt = now;
    if (!active || !lastFix || now - lastHeadingPush < HEADING_PUSH_MS) return;
    if (lastFix.heading !== undefined && angleDiff(lastFix.heading, deg) < HEADING_PUSH_DEG) return;
    lastHeadingPush = now;
    rebuild(now);
  }

  stops.push(watchAppActive(onActive));
  stops.push(watchHeading(onHeading));
  stops.push(
    watchBattery((percent) => {
      battery = percent;
    }),
  );
  stops.push(
    useSession.subscribe((state, prev) => {
      if (state.invisible === prev.invisible) return;
      syncBackground();
      if (!state.invisible) {
        // Visible again: friends should not wait a full interval to see it.
        cadence.reset();
        publishedTs = 0;
        publish(Date.now());
      }
    }),
  );
  const timer = setInterval(tick, TICK_MS);
  stops.push(() => clearInterval(timer));

  void evaluate(true);

  return {
    request,
    stop() {
      if (disposed) return;
      disposed = true;
      for (const stop of stops) stop();
      stopWatchers();
      setStatus({ busy: false });
      // The next account on this phone must not start from this one's position.
      useFriends.getState().setMyFix(null);
    },
  };
}
