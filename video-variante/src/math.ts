export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const seg = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));
export const smooth = (x: number): number => x * x * (3 - 2 * x);
export const inOut = (x: number): number => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);
export const out = (x: number): number => 1 - (1 - x) ** 4;
export const inn = (x: number): number => x ** 3;
export const back = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2);
export const decay = (t: number, at: number, k: number): number => (t < at ? 0 : Math.exp(-(t - at) * k));
/** Same number for the same seed, on every render worker. */
export const rnd = (n: number): number => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Colour between two hex colours. */
export function hex(a: string, b: string, t: number): string {
  const p = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b); return `rgb(${x.map((v, i) => Math.round(mix(v, y[i], clamp(t)))).join(',')})`;
}
