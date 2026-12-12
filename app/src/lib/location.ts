/** Foreground GPS: my last fix in a store, published to my groups at most every 5 s. */
import { Geolocation } from '@capacitor/geolocation';
import { create } from 'zustand';
import { NIBIRU_CENTER } from '@/data';
import { metresFrom, zoneAt } from '@/data/zones';
import { sendRelay } from '@/lib/relay';

interface LocationState {
  fix: { lng: number; lat: number; accuracy: number; at: number } | null;
  denied: boolean;
}

export const useMyLocation = create<LocationState>()(() => ({ fix: null, denied: false }));

let started = false;
let lastSent = 0;

/** Asks for permission, so call it when the map first opens, not at launch. */
export async function startLocation(): Promise<void> {
  if (started) return;
  started = true;
  try {
    await Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 15_000 }, (pos, err) => {
      if (err || !pos) {
        if (/denied|permission/i.test(String(err?.message ?? err))) useMyLocation.setState({ denied: true });
        return;
      }
      const { longitude: lng, latitude: lat, accuracy } = pos.coords;
      useMyLocation.setState({ fix: { lng, lat, accuracy, at: Date.now() }, denied: false });
      if (Date.now() - lastSent > 5000 && sendRelay({ t: 'loc', lng, lat })) lastSent = Date.now();
    });
  } catch {
    started = false;
    useMyLocation.setState({ denied: true });
  }
}

/** Zone I am standing in, or null (unknown position, or not at the festival). */
export function currentZoneId(): string | null {
  const { fix } = useMyLocation.getState();
  if (!fix) return null;
  const { east, north } = metresFrom(NIBIRU_CENTER, [fix.lng, fix.lat]);
  return zoneAt(east, north)?.id ?? null;
}
