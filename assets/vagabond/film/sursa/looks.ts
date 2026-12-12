/** What stands on which reel, and when. `m` the young man, `f` the young woman; 0 is their own plain clothes. */
export const BANDS = [0, 0.548, 0.858, 1];
/** Small corrections so that every body stands in the same place. Filled in from measurements. */
const k = { z: 1.13, x: 0, y: 0 }, kf = { z: 1.13, x: 0, y: -0.004 };
export const FIT: Record<string, { z: number; x: number; y: number }> = { m0: k, m1: k, m2: k, m3: k, m4: k, m5: k, m6: k, f0: kf, f1: { ...kf, x: 0.004 }, f2: kf, f3: kf, f4: kf, f5: kf };
export const ITEMS = ['p-hanorac', 'p-bomber', 'p-tricou', 'p-vesta', 'p-cargo', 'p-bocanci', 'p-sapca', 'p-geanta'];
type R = { at: number; n: string }[];
const B = 0.6, r = (...l: [number, string][]): R => l.map(([k, n]) => ({ at: k * B, n }));
/** 12 beats: four tops, the trousers, the boots, the hoodie that goes with them, then whole outfits. */
const whole: [number, string][] = [[8, 'm5'], [9, 'm6'], [10, 'm3'], [11, 'm1']];
const late = (list: R, d: number): R => list.map((x, i) => ({ ...x, at: i ? x.at + d : x.at }));
export const GUY: [R, R, R] = [
  r([0, 'm1'], [1, 'm2'], [2, 'm3'], [3, 'm4'], [6, 'm1'], ...whole),
  r([0, 'm0'], [4, 'm1'], ...whole.map(([k, n]): [number, string] => [k + 0.1, n])),
  r([0, 'm0'], [5, 'm1'], ...whole.map(([k, n]): [number, string] => [k + 0.2, n])),
];
/** Which piece the dial points at: its place in ITEMS, going round and round. */
export const PICKS: R = r([0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '8']);
const run = (...l: string[]): [R, R, R] => { const x = l.map((n, i) => ({ at: i * 0.3, n })); return [x, late(x, 0.03), late(x, 0.06)]; };
export const GIRL = { left: run('m1', 'm3', 'm4', 'm5', 'm6', 'm1', 'm2', 'm4', 'm3', 'm5', 'm1', 'm6', 'm4', 'm2'), right: run('f0', 'f1', 'f3', 'f4', 'f5', 'f2', 'f1', 'f3', 'f4', 'f5', 'f1', 'f3', 'f5', 'f2') };
