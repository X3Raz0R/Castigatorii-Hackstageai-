import type { LngLat, LocationFix } from '@shared/contracts';

const EARTH_RADIUS_M = 6_371_008.8;
/** Metres per degree of latitude; the same constant the official venue map uses. */
const M_PER_DEG = 111_320;
/** Slow festival-crowd walking pace. */
export const WALK_SPEED_MPS = 1.25;

const rad = (deg: number): number => (deg * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

/** Great-circle distance in metres. */
export function haversine(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from a to b, degrees clockwise from north, 0–360. */
export function bearing(a: LngLat, b: LngLat): number {
  const φ1 = rad(a[1]);
  const φ2 = rad(b[1]);
  const dλ = rad(b[0] - a[0]);
  const y = Math.sin(dλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Point reached by travelling `distanceM` from `origin` on `bearingDeg`. */
export function destination(origin: LngLat, distanceM: number, bearingDeg: number): LngLat {
  const δ = distanceM / EARTH_RADIUS_M;
  const θ = rad(bearingDeg);
  const φ1 = rad(origin[1]);
  const λ1 = rad(origin[0]);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 =
    λ1 +
    Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return [((deg(λ2) + 540) % 360) - 180, deg(φ2)];
}

/**
 * Local equirectangular projection around `origin`: metres east/north → lng/lat.
 * Accurate to centimetres at venue scale and identical to the projection in
 * docs/venue-research.md, so its metre tables can be used as-is.
 */
export function metresToLngLat(origin: LngLat, eastM: number, northM: number): LngLat {
  return [
    origin[0] + eastM / (M_PER_DEG * Math.cos(rad(origin[1]))),
    origin[1] + northM / M_PER_DEG,
  ];
}

/** Alias that reads better at call sites that move a point. */
export const offsetLngLat = metresToLngLat;

/** Inverse of `metresToLngLat`. */
export function lngLatToMetres(origin: LngLat, point: LngLat): { east: number; north: number } {
  return {
    east: (point[0] - origin[0]) * M_PER_DEG * Math.cos(rad(origin[1])),
    north: (point[1] - origin[1]) * M_PER_DEG,
  };
}

export function fixToLngLat(fix: Pick<LocationFix, 'lat' | 'lng'>): LngLat {
  return [fix.lng, fix.lat];
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Interpolates along the shorter arc; both angles in degrees. */
export function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

export function lerpLngLat(a: LngLat, b: LngLat, t: number): LngLat {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}

/** Blend between two fixes of the same user; `t` is clamped to 0–1. */
export function lerpFix(a: LocationFix, b: LocationFix, t: number): LocationFix {
  const k = Math.max(0, Math.min(1, t));
  const heading =
    a.heading !== undefined && b.heading !== undefined
      ? lerpAngle(a.heading, b.heading, k)
      : (b.heading ?? a.heading);
  return {
    ...b,
    lat: lerp(a.lat, b.lat, k),
    lng: lerp(a.lng, b.lng, k),
    acc: lerp(a.acc, b.acc, k),
    ts: Math.round(lerp(a.ts, b.ts, k)),
    ...(heading !== undefined ? { heading } : {}),
  };
}

/** Closed ring of a rectangle centred on `center`, optionally rotated clockwise. */
export function rectFootprint(
  center: LngLat,
  widthM: number,
  depthM: number,
  rotationDeg = 0,
): LngLat[] {
  const hw = widthM / 2;
  const hd = depthM / 2;
  const θ = rad(rotationDeg);
  const corners: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  const ring = corners.map(([x, y]) =>
    metresToLngLat(
      center,
      x * Math.cos(θ) + y * Math.sin(θ),
      -x * Math.sin(θ) + y * Math.cos(θ),
    ),
  );
  ring.push(ring[0]);
  return ring;
}

/** [west, south, east, north] box reaching `halfWidthM` / `halfHeightM` from the centre. */
export function boundsAround(
  center: LngLat,
  halfWidthM: number,
  halfHeightM: number,
): [number, number, number, number] {
  const sw = metresToLngLat(center, -halfWidthM, -halfHeightM);
  const ne = metresToLngLat(center, halfWidthM, halfHeightM);
  return [sw[0], sw[1], ne[0], ne[1]];
}

/** "85 m", "240 m", "1.2 km" (Romanian uses a decimal comma). */
export function formatDistance(metres: number, lang: 'en' | 'ro' = 'en'): string {
  const m = Math.max(0, metres);
  if (m < 1000) {
    const rounded = m < 100 ? Math.round(m) : Math.round(m / 10) * 10;
    if (rounded < 1000) return `${rounded} m`;
  }
  const km = m / 1000;
  const text = km < 10 ? km.toFixed(1) : String(Math.round(km));
  return `${lang === 'ro' ? text.replace('.', ',') : text} km`;
}

/** Whole minutes on foot, never less than 1. */
export function walkMinutes(metres: number): number {
  return Math.max(1, Math.ceil(Math.max(0, metres) / (WALK_SPEED_MPS * 60)));
}
