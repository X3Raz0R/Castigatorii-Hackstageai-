/** One devicemotion event as a swing sample; null when the phone has no gyroscope. */
import type { SwingSample } from './swing';

export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function readMotion(e: DeviceMotionEvent, ios: boolean): SwingSample | null {
  const r = e.rotationRate;
  const g = e.accelerationIncludingGravity;
  if (!r || r.alpha === null || r.beta === null || r.gamma === null || !g || g.x === null || g.y === null || g.z === null) return null;
  const a = e.acceleration;
  // iOS reports gravity with the opposite sign.
  const sign = ios ? -1 : 1;
  const up = { x: (g.x - (a?.x ?? 0)) * sign, y: (g.y - (a?.y ?? 0)) * sign, z: (g.z - (a?.z ?? 0)) * sign };
  // Chromium and WebKit, against the old drafts: alpha turns round x, beta round y, gamma round z.
  return { t: e.timeStamp, rx: r.alpha, ry: r.beta, rz: r.gamma, up };
}
