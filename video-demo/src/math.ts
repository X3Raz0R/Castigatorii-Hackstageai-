export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0..1 between two moments, in seconds. */
export const seg = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));
export const smooth = (x: number): number => x * x * (3 - 2 * x);
export const inOut = (x: number): number => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);
export const out = (x: number): number => 1 - (1 - x) ** 4;
export const inn = (x: number): number => x ** 3;
/** Falls back after a hit. */
export const decay = (t: number, at: number, k: number): number => (t < at ? 0 : Math.exp(-(t - at) * k));
export type V3 = [number, number, number];
export const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
