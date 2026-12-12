/** The whole film as functions of time. Seconds everywhere; 120 beats a minute, so a bar is two seconds. */
import { decay, inOut, inn, mix, mix3, out, seg, smooth } from './math';
import type { V3 } from './math';

export const FPS = 60;
export const LENGTH = 47;

/** Moments that sound and picture share. */
export const AT = { shutter: 3.0, tap: 5.0, flick: 7.3, land: 8.0, mosaic: 12, mirror: 18, dress: 20, disco: 22, planets: 24, golf: 26, hit: 27.7, sunk: 30.9, phone: 32, dive: 34, logo: 41.5 };

/** Recordings of the running app and portal, one picture per 1/60 s. */
export interface Pictures {
  disc: string;
  /** What is on the ring's other side while it turns. */
  back: string | null;
  phone: string | null;
  full: string | null;
}
const COUNT = { throwPortal: 720, throwPhone: 720, mosaic: 480, mirror: 516, golf: 420, corner: 300, map: 540, tokyo: 180, kepra: 180 };
const pic = (dir: string, sec: number, n: number): string => `${dir}/${String(Math.max(0, Math.min(n - 1, Math.round(sec * FPS)))).padStart(5, '0')}.jpg`;

/** The photo hits the portal here in its own recording. */
export const LAND_IN_CLIP = 8.04;
/** Last moment with nothing in front of Tokyo. */
export const IDLE_UNTIL = 7.5;
export const MAP_FROM = 1.0;

const disc = (t: number): string => {
  if (t < AT.land) return pic('throw-portal', Math.min(t, IDLE_UNTIL), COUNT.throwPortal);
  if (t < AT.mosaic) return pic('throw-portal', LAND_IN_CLIP + t - AT.land, COUNT.throwPortal);
  if (t < AT.mirror) return pic('mosaic-portal', t - AT.mosaic, COUNT.mosaic);
  if (t < AT.golf) return pic('mirror-full-portal', t - AT.mirror, COUNT.mirror);
  if (t < AT.phone) return pic('golf-portal', t - AT.golf, COUNT.golf);
  return pic('tokyo-portal', t - AT.phone, COUNT.tokyo);
};

/** The ring turns half way round between chapters. */
const TURNS = [AT.mirror, AT.golf];
export const TURN = 0.42;
export function turn(t: number): number {
  for (const at of TURNS) if (Math.abs(t - at) < TURN) return inOut(seg(t, at - TURN, at + TURN));
  return 0;
}

export function pictures(t: number): Pictures {
  const turning = turn(t) > 0 ? TURNS.find((at) => Math.abs(t - at) < TURN) : undefined;
  const phone = t < AT.land + 0.1 ? pic('throw-phone', t, COUNT.throwPhone) : t >= AT.golf - TURN && t < AT.phone ? pic('golf-phone', Math.max(0, t - AT.golf), COUNT.golf) : t >= AT.phone && t < AT.dive + 0.6 ? pic('corner-phone', t - AT.phone + 0.35, COUNT.corner) : null;
  return {
    disc: turning !== undefined ? disc(Math.min(t, turning - 0.01)) : disc(t),
    back: turning !== undefined ? disc(Math.max(t, turning)) : null,
    phone,
    full: t >= AT.dive && t < AT.logo + 1.2 ? pic('mapwide', MAP_FROM + (t - AT.dive) * 1.0, COUNT.map) : null,
  };
}

export interface Shot {
  cam: V3;
  look: V3;
  fov: number;
  roll: number;
  /** Blur of everything behind the phone, in pixels of a 1080 picture. */
  soft: number;
  phone: { at: V3; rot: V3; show: boolean };
  /** The photo on its way, or null. */
  card: { at: V3; rot: V3; h: number } | null;
  spin: number;
  flash: number;
  /** How far the couple stands into the picture, 0 = out. */
  couple: number;
  blur: boolean;
}

/** The ring's middle. It stands on the floor. */
export const HUB: V3 = [0, 1.22, 0];
const hide = { at: [0, -9, 0] as V3, rot: [0, 0, 0] as V3, show: false };
const D = 5.2; // where the phone is held, in front of the ring
const breathe = (t: number, k = 1): V3 => [Math.sin(t * 0.9) * 0.0016 * k, Math.sin(t * 1.27 + 1) * 0.0013 * k, 0];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export function shot(t: number): Shot {
  const flash = decay(t, AT.land, 3.4) + 0.5 * decay(t, 15.05, 4) + 0.5 * decay(t, 17.05, 4) + 0.7 * decay(t, AT.sunk, 3);
  const s: Shot = { cam: [0, 1.2, 4], look: HUB, fov: 32, roll: 0, soft: 0, phone: hide, card: null, spin: turn(t), flash, couple: 0, blur: false };

  if (t < AT.land) {
    // One take: out of the lens, round the phone, then after the photo.
    const a = out(seg(t, 0, 2.6)), b = inOut(seg(t, 3.5, 5.4)), kick = decay(t, AT.shutter, 9);
    const base: V3 = [0, 1.16, D];
    const back = seg(t, 6.75, 7.22), up = out(seg(t, AT.flick, AT.flick + 0.16)), settle = smooth(seg(t, AT.flick + 0.2, 7.9));
    const wind = smooth(back) * (1 - up);
    s.phone = {
      at: add(add(base, breathe(t, 1.4)), [0, -0.007 * wind + 0.026 * up - 0.05 * settle, 0.01 * wind]),
      rot: [mix(0.02, -0.06, b) + 0.42 * wind - 0.34 * up * (1 - settle) + 0.03 * kick, mix(mix(0.42, 0.3, a), -0.3, b) + Math.sin(t * 0.8) * 0.02, mix(-0.03, 0.03, b)],
      show: true,
    };
    const near: V3 = [0.004, 1.178, D + 0.05], first: V3 = [-0.052, 1.168, D + 0.235], second: V3 = [0.054, 1.163, D + 0.228];
    s.cam = mix3(mix3(near, first, a), second, b);
    s.look = mix3(mix3([0.004, 1.178, D], [-0.046, 1.164, D], a), [0.05, 1.166, D], b);
    s.fov = 30;
    s.soft = mix(26, 15, a);
    const go = inn(seg(t, AT.flick + 0.1, AT.land));
    if (go > 0) {
      s.cam = mix3(s.cam, [0, 1.24, 3.62], go);
      s.look = mix3(s.look, HUB, Math.min(1, go * 2.2));
      s.fov = mix(30, 44, go);
      s.soft = 15 * (1 - Math.min(1, go * 3));
      s.roll = Math.sin(go * Math.PI) * 0.05;
      s.blur = true;
      const f = seg(t, AT.flick + 0.1, AT.land), e = f ** 2.1;
      s.card = { at: mix3([0, 1.2, D], [0, HUB[1], 0.1], e), rot: [-((1 - f) ** 1.5) * Math.PI * 2, (1 - f) * 0.5, (1 - f) * -0.5], h: mix(0.042, 2.05, e) };
      s.card.at[1] += Math.sin(f * Math.PI) * 0.1 * (1 - e * 0.4);
    }
    return s;
  }
  if (t < AT.mosaic) {
    const hit = decay(t, AT.land, 5), far = out(seg(t, AT.land, 11)), drift = seg(t, AT.land, AT.mosaic);
    s.cam = [mix(0, -0.62, smooth(far)) - drift * 0.35, mix(1.24, 0.94, far), mix(3.62, 5.5, far) - drift * 0.2];
    s.look = [mix(0, -0.78, smooth(far)), mix(1.22, 1.24, far), 0];
    s.fov = mix(44, 34, far);
    s.cam[0] += Math.sin((t - AT.land) * 68) * 0.028 * hit; s.cam[1] += Math.cos((t - AT.land) * 57) * 0.028 * hit;
    s.couple = out(seg(t, 8.5, 10.4));
    s.blur = t < 8.35;
    return s;
  }
  if (t < AT.mirror - TURN) {
    const a = inOut(seg(t, 12, 14.3)), b = smooth(seg(t, 14.2, 17.6));
    s.cam = mix3(mix3([-0.97, 0.94, 5.3], [0.5, 1.34, 3.75], a), [0.75, 1.12, 3.95], b);
    s.look = mix3(mix3([-0.78, 1.24, 0], [0.84, 1.22, 0], a), [1.1, 1.22, 0], b);
    s.fov = mix(34, 38, a);
    s.couple = 1 - smooth(seg(t, 12, 12.9));
    return s;
  }
  if (t < AT.golf - TURN) {
    const from: V3 = [0.75, 1.12, 3.95], k = out(seg(t, 17.5, 18.8));
    // Every look gets its own angle, on the beat.
    const angles: [V3, V3][] = [[[-0.5, 1.08, 3.8], [-0.78, 1.2, 0]], [[-0.2, 1.32, 3.62], [-0.84, 1.22, 0]], [[-1.2, 0.8, 3.6], [-0.8, 1.2, 0]], [[-0.2, 1.1, 3.7], [-0.8, 1.22, 0]]];
    const i = t < AT.dress ? 0 : t < AT.disco ? 1 : t < AT.planets ? 2 : 3, at = [AT.mirror, AT.dress, AT.disco, AT.planets][i], u = t - at, p = angles[i];
    s.cam = [p[0][0] + u * 0.05 * (i % 2 ? -1 : 1), p[0][1], p[0][2] - 0.1 * out(Math.min(1, Math.max(0, u) / 2))];
    s.look = p[1]; s.fov = 38;
    if (i === 0) { s.cam = mix3(from, s.cam, k); s.look = mix3([1.1, 1.22, 0], s.look, k); }
    s.flash += i > 0 ? 0.35 * decay(t, at, 5) : 0;
    s.blur = s.spin > 0;
    return s;
  }
  if (t < AT.phone) {
    const k = out(seg(t, AT.golf - TURN, 27)), swing = t - AT.hit, e = smooth(seg(t, 29.0, 30.8));
    s.cam = mix3([-0.3, 1.1, 3.45], mix3([-0.42, 1.2, 4.3], [0.1, 1.24, 3.75], e), k);
    s.look = mix3([-0.7, 1.22, 0], mix3([-0.5, 1.2, 0], [0.1, 1.24, 0], e), k);
    s.fov = 36;
    const arrive = out(seg(t, 25.9, 26.9)), leave = smooth(seg(t, 28.9, 29.9));
    // Back, then through, like a club.
    const back = smooth(seg(t, 26.6, 27.55)) * (1 - out(seg(swing, -0.12, 0.1))), through = out(seg(swing, -0.12, 0.2)) * (1 - smooth(seg(swing, 0.35, 1.2)));
    const c = s.cam;
    s.phone = { at: [c[0] + 0.0915 - back * 0.01 + (1 - arrive) * 0.04 + leave * 0.09, c[1] - 0.004 - (1 - arrive) * 0.14 - back * 0.008 + through * 0.012, c[2] - 0.232], rot: [0.04 + 0.3 * back - 0.38 * through, -0.36 + Math.sin(t) * 0.02, -0.05 - 0.36 * back + 0.32 * through], show: leave < 1 };
    s.blur = s.spin > 0 || Math.abs(swing) < 0.2;
    return s;
  }
  // The phone again, then into its map.
  const a = out(seg(t, AT.phone, AT.phone + 0.8)), go = inn(seg(t, AT.dive - 0.45, AT.dive + 0.12));
  s.phone = { at: add([0, 1.2, D], breathe(t)), rot: [mix(0.5, 0, a) * (1 - go), mix(-0.9, -0.16, a) * (1 - go), mix(0.2, 0.02, a) * (1 - go)], show: true };
  s.cam = mix3(mix3([0.1, 1.1, D + 0.34], [-0.03, 1.2, D + 0.235], a), [0, 1.198, D + 0.028], go);
  s.look = mix3([-0.03, 1.2, D], [0, 1.198, D], go);
  s.fov = 30; s.soft = 16; s.blur = go > 0 || t < AT.phone + 0.25;
  return s;
}
