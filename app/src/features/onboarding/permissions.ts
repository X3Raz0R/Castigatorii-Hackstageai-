import { isNative } from '@/lib/platform';

export type LocationAnswer = 'granted' | 'denied' | 'unavailable';

const WEB_TIMEOUT_MS = 12_000;

/**
 * Shows the system location prompt (foreground permission) and reports the answer.
 * Must be called from a tap.
 *
 * No "allow all the time" prompt is needed: features/location starts its location
 * foreground service while the app is visible, which Android lets keep running on
 * the while-in-use grant, so the 60 s background ping works with this answer alone.
 */
export async function requestLocation(): Promise<LocationAnswer> {
  if (isNative) {
    try {
      const { Geolocation } = await import('@capacitor/geolocation');
      const status = await Geolocation.requestPermissions({ permissions: ['location'] });
      return status.location === 'granted' || status.coarseLocation === 'granted' ? 'granted' : 'denied';
    } catch {
      // The plugin throws when system location services are switched off.
      return 'unavailable';
    }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'unavailable';
  return new Promise<LocationAnswer>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve('granted'),
      // Only an explicit refusal counts; a timeout or "no fix yet" still means we may ask later.
      (err) => resolve(err.code === err.PERMISSION_DENIED ? 'denied' : 'granted'),
      { enableHighAccuracy: false, timeout: WEB_TIMEOUT_MS, maximumAge: 60_000 },
    );
  });
}
