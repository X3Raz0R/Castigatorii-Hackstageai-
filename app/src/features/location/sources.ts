/**
 * The platform side of location: permissions, the foreground watcher, the
 * background (foreground-service) watcher, compass, battery, app state.
 * Native goes through Capacitor plugins, the browser through web APIs; the
 * tracker above only sees `RawFix` and `Stop` handles.
 */
import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Geolocation } from '@capacitor/geolocation';
import type { Position } from '@capacitor/geolocation';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import { isNative } from '@/lib/platform';
import { headingFromOrientation } from './cadence';
import type { RawFix } from './cadence';

/**
 * `prompt`: can still be asked. `denied`: only the system settings can change it.
 * `disabled`: the phone's Location switch is off. `unsupported`: no geolocation at all.
 */
export type Permission = 'granted' | 'prompt' | 'denied' | 'disabled' | 'unsupported';

export type SourceErrorKind = 'denied' | 'disabled' | 'unavailable';
export type Stop = () => void;

// The plugin ships types only; the native side registers under this name.
const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

const HIGH_ACCURACY = {
  enableHighAccuracy: true,
  timeout: 20_000,
  maximumAge: 0,
} as const;

/** Error codes of @capacitor/geolocation on Android (GeolocationErrors.kt). */
const GLOC_DENIED = 'OS-PLUG-GLOC-0003';
const GLOC_DISABLED = ['OS-PLUG-GLOC-0007', 'OS-PLUG-GLOC-0009', 'OS-PLUG-GLOC-0017'];

function errorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) return String((err as { code: unknown }).code);
  return '';
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) return String((err as { message: unknown }).message);
  return String(err);
}

function classifyNative(err: unknown): SourceErrorKind {
  const code = errorCode(err);
  const text = errorMessage(err).toLowerCase();
  if (code === GLOC_DENIED || code === 'NOT_AUTHORIZED' || text.includes('denied')) {
    // The background plugin reports "Location services disabled." with the NOT_AUTHORIZED code too.
    return text.includes('disabled') || text.includes('not enabled') ? 'disabled' : 'denied';
  }
  if (GLOC_DISABLED.includes(code) || text.includes('not enabled') || text.includes('disabled')) return 'disabled';
  return 'unavailable';
}

function classifyWeb(err: GeolocationPositionError): SourceErrorKind {
  return err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable';
}

function hasWebGeolocation(): boolean {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator;
}

function fromNumber(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

type Coords = Position['coords'] | GeolocationCoordinates;

function rawFromCoords(coords: Coords, timestamp: number, source: RawFix['source']): RawFix {
  const raw: RawFix = {
    lat: coords.latitude,
    lng: coords.longitude,
    acc: fromNumber(coords.accuracy) ?? 255,
    ts: timestamp,
    source,
  };
  const heading = fromNumber(coords.heading);
  // Android reports -1 and browsers NaN when there is no heading.
  if (heading !== undefined && heading >= 0) raw.heading = heading;
  const speed = fromNumber(coords.speed);
  if (speed !== undefined && speed >= 0) raw.speed = speed;
  return raw;
}

// ───────────────────────────── permission ────────────────────────────

export async function checkPermission(): Promise<Permission> {
  if (isNative) {
    try {
      const status = await Geolocation.checkPermissions();
      // Approximate-only is still a position friends can use.
      if (status.location === 'granted' || status.coarseLocation === 'granted') return 'granted';
      return status.location === 'denied' ? 'denied' : 'prompt';
    } catch (err) {
      // checkPermissions only throws when the phone's Location switch is off.
      return classifyNative(err) === 'denied' ? 'denied' : 'disabled';
    }
  }
  if (!hasWebGeolocation()) return 'unsupported';
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    return status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt';
  } catch {
    // No Permissions API: the browser will ask when the watcher starts.
    return 'prompt';
  }
}

/** Shows the system permission dialog (or the browser's) and reports the outcome. */
export async function requestPermission(): Promise<Permission> {
  if (isNative) {
    try {
      const status = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
      if (status.location === 'granted' || status.coarseLocation === 'granted') return 'granted';
      // After a refusal Android answers 'denied' once it will no longer show the dialog.
      return status.location === 'denied' ? 'denied' : 'prompt';
    } catch (err) {
      return classifyNative(err) === 'denied' ? 'denied' : 'disabled';
    }
  }
  if (!hasWebGeolocation()) return 'unsupported';
  // Browsers have no request API: asking for a position is the request.
  return new Promise<Permission>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve('granted'),
      (err) => resolve(classifyWeb(err) === 'denied' ? 'denied' : 'granted'),
      HIGH_ACCURACY,
    );
  });
}

/** One fresh position. On Android this also raises the "turn on Location" system dialog. */
/**
 * One position. `lowPower` (the background heartbeat) accepts a network or
 * cached fix up to a minute old instead of waking the GPS.
 */
export async function currentPosition(opts?: { lowPower?: boolean }): Promise<RawFix> {
  const low = opts?.lowPower === true;
  const options = low ? { enableHighAccuracy: false, timeout: 20_000, maximumAge: 60_000 } : HIGH_ACCURACY;
  const source = low ? 'bg' : 'fg';
  if (isNative) {
    const pos = await Geolocation.getCurrentPosition(options);
    return rawFromCoords(pos.coords, pos.timestamp, source);
  }
  return new Promise<RawFix>((resolve, reject) => {
    if (!hasWebGeolocation()) {
      reject(new Error('geolocation unsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(rawFromCoords(pos.coords, pos.timestamp, source)),
      reject,
      options,
    );
  });
}

export function classifyError(err: unknown): SourceErrorKind {
  if (isNative) return classifyNative(err);
  if (typeof GeolocationPositionError !== 'undefined' && err instanceof GeolocationPositionError) {
    return classifyWeb(err);
  }
  return 'unavailable';
}

/** Opens this app's page in the system settings. False where that is impossible (browser). */
export async function openAppSettings(): Promise<boolean> {
  if (!isNative) return false;
  try {
    await BackgroundGeolocation.openSettings();
    return true;
  } catch {
    return false;
  }
}

// ───────────────────────────── watchers ──────────────────────────────

/**
 * Wraps "start returns an id later" APIs so that `stop()` is safe at any time,
 * including before the id arrives.
 */
function lateStop(start: Promise<string>, clear: (id: string) => Promise<unknown> | void): Stop {
  let stopped = false;
  let id: string | null = null;
  const release = (): void => {
    if (id === null) return;
    const current = id;
    id = null;
    try {
      void Promise.resolve(clear(current)).catch(() => {});
    } catch {
      // already gone
    }
  };
  start
    .then((value) => {
      id = value;
      if (stopped) release();
    })
    .catch(() => {});
  return () => {
    stopped = true;
    release();
  };
}

/** Metres the background watcher needs before it reports a new position. */
export const BACKGROUND_DISTANCE_M = 15;

/** High-accuracy positions while the app is open. */
export function watchForeground(onFix: (raw: RawFix) => void, onError: (kind: SourceErrorKind) => void): Stop {
  if (isNative) {
    const start = Geolocation.watchPosition(
      // Fused provider: ask for a fix every 2 s, accept them up to once a second.
      { ...HIGH_ACCURACY, interval: 2000, minimumUpdateInterval: 1000 },
      (position, err) => {
        if (position) onFix(rawFromCoords(position.coords, position.timestamp, 'fg'));
        else if (err) onError(classifyNative(err));
      },
    );
    start.catch((err: unknown) => onError(classifyNative(err)));
    return lateStop(start, (id) => Geolocation.clearWatch({ id }));
  }
  if (!hasWebGeolocation()) {
    onError('unavailable');
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(
    (pos) => onFix(rawFromCoords(pos.coords, pos.timestamp, 'fg')),
    (err) => onError(classifyWeb(err)),
    { ...HIGH_ACCURACY, maximumAge: 2000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

export interface BackgroundNotice {
  title: string;
  message: string;
}

/**
 * Positions that keep coming when the app is not on screen. Android only: the
 * plugin runs a foreground service, which must show `notice` for as long as it
 * lives. The service delivers about one fix a second; the tracker throttles.
 */
export function watchBackground(
  notice: BackgroundNotice,
  onFix: (raw: RawFix) => void,
  onError: (kind: SourceErrorKind) => void,
): Stop {
  if (!isNative) return () => {};
  const add = (): Promise<string> =>
    BackgroundGeolocation.addWatcher(
      {
        backgroundTitle: notice.title,
        backgroundMessage: notice.message,
        // The tracker owns the permission flow; the plugin must not open its own dialog.
        requestPermissions: false,
        stale: false,
        // Only report real movement; the tracker's low-power heartbeat covers standing still.
        // (The plugin still runs its provider at 1 Hz natively; this cuts the JS wake-ups.)
        distanceFilter: BACKGROUND_DISTANCE_M,
      },
      (location, err) => {
        if (location) {
          const raw: RawFix = {
            lat: location.latitude,
            lng: location.longitude,
            acc: fromNumber(location.accuracy) ?? 255,
            ts: location.time ?? Date.now(),
            source: 'bg',
          };
          const speed = fromNumber(location.speed);
          if (speed !== undefined && speed >= 0) raw.speed = speed;
          // Here `bearing` is the direction of travel, not the compass.
          const bearing = fromNumber(location.bearing);
          if (bearing !== undefined && bearing >= 0) raw.heading = bearing;
          onFix(raw);
        } else if (err) {
          onError(classifyNative(err));
        }
      },
    );
  // The plugin binds its service asynchronously at start-up; "Service not running." means "too early".
  const start = add().catch(
    () => new Promise<string>((resolve, reject) => setTimeout(() => add().then(resolve, reject), 1200)),
  );
  start.catch((err: unknown) => onError(classifyNative(err)));
  return lateStop(start, (id) => BackgroundGeolocation.removeWatcher({ id }));
}

/**
 * Android 13+ hides the foreground-service notification unless the user allows
 * notifications. Tracking works either way; this only asks once.
 */
export async function ensureNotificationPermission(): Promise<void> {
  if (!isNative) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'prompt' || status.display === 'prompt-with-rationale') {
      await LocalNotifications.requestPermissions();
    }
  } catch {
    // The notification is a courtesy, never a reason to stop.
  }
}

// ─────────────────────────── compass, battery ────────────────────────

type OrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

/** Compass heading in degrees clockwise from north, where the device has one. */
export function watchHeading(onHeading: (deg: number) => void): Stop {
  if (typeof window === 'undefined') return () => {};
  let sawAbsolute = false;
  const read = (event: Event, absoluteChannel: boolean): void => {
    const e = event as OrientationEvent;
    const reading = { alpha: e.alpha, absolute: e.absolute || absoluteChannel, webkitCompassHeading: e.webkitCompassHeading };
    const angle = typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : 0;
    const heading = headingFromOrientation(reading, angle);
    if (heading !== undefined) onHeading(heading);
  };
  const onAbsolute = (event: Event): void => {
    sawAbsolute = true;
    read(event, true);
  };
  // Android fires both; the plain event is relative to an arbitrary start there.
  const onPlain = (event: Event): void => {
    if (!sawAbsolute) read(event, false);
  };
  window.addEventListener('deviceorientationabsolute', onAbsolute);
  window.addEventListener('deviceorientation', onPlain);
  return () => {
    window.removeEventListener('deviceorientationabsolute', onAbsolute);
    window.removeEventListener('deviceorientation', onPlain);
  };
}

interface BatteryManagerLike extends EventTarget {
  level: number;
}

/** Battery level 0–100 now and whenever it changes. Silent where the Battery API is missing. */
export function watchBattery(onLevel: (percent: number) => void): Stop {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> }) : null;
  if (!nav || typeof nav.getBattery !== 'function') return () => {};
  let battery: BatteryManagerLike | null = null;
  let stopped = false;
  const report = (): void => {
    if (battery && Number.isFinite(battery.level)) onLevel(battery.level * 100);
  };
  nav
    .getBattery()
    .then((manager) => {
      if (stopped) return;
      battery = manager;
      report();
      manager.addEventListener('levelchange', report);
    })
    .catch(() => {});
  return () => {
    stopped = true;
    battery?.removeEventListener('levelchange', report);
  };
}

// ───────────────────────────── app state ─────────────────────────────

export function isAppActive(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

/** Fires when the app goes to the background or comes back. */
export function watchAppActive(onChange: (active: boolean) => void): Stop {
  const stops: Stop[] = [];
  if (isNative) {
    let handle: PluginListenerHandle | null = null;
    let stopped = false;
    App.addListener('appStateChange', (state) => onChange(state.isActive))
      .then((h) => {
        if (stopped) void h.remove();
        else handle = h;
      })
      .catch(() => {});
    stops.push(() => {
      stopped = true;
      void handle?.remove();
    });
  }
  if (typeof document !== 'undefined') {
    const onVisibility = (): void => onChange(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    stops.push(() => document.removeEventListener('visibilitychange', onVisibility));
  }
  return () => {
    for (const stop of stops) stop();
  };
}
