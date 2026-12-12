/**
 * The Nibiru base scene: our own stylized low-poly night map of the venue,
 * generated in code from the layout in docs/venue-research.md (metres east /
 * north of the centre). Nothing here is fetched; it is built once and cached.
 *
 * Stages and gates are not drawn here (see pois.ts) so they stay in sync with
 * the data they come from.
 */
import type { FeatureCollection } from 'geojson';
import { NIBIRU_CENTER, walkGraphOf } from '@/data';
import { collection, disc, distanceToSegment, mix, mulberry32, projector, rect, roundedRect, smooth } from './geometry';
import type { LineFeature, PointFeature, PolygonFeature, XY } from './geometry';

export const NIGHT = {
  background: '#06070a',
  field: '#0b0d12',
  ground: '#11141b',
  groundEdge: '#1a1e27',
  lawn: '#143726',
  lawnLight: '#1a4730',
  path: '#262b36',
  promenade: '#2c313d',
  plaza: '#161a22',
  arena: '#13161d',
  sand: '#1d1c1f',
  sea: '#061230',
  seaShallow: '#0a2147',
  foam: '#2c4f86',
  camping: '#0d1016',
  asphalt: '#121419',
  road: '#1a1d24',
  roadLine: '#3a3f4b',
  rail: '#4a505c',
  fence: '#545b69',
} as const;

export interface BaseScene {
  /** Flat polygons: `color`, `z` (draw order). */
  fills: FeatureCollection;
  /** Lines: `color`, `w` (metres), `z`, `o` (opacity). */
  lines: FeatureCollection;
  /** Dashed lines (rail sleepers, parking bays): `color`, `w`. */
  dashes: FeatureCollection;
  /** Extrusions: `color`, `base`, `height` (metres). */
  solids: FeatureCollection;
  /** Light pools on the ground: `color`, `r` (metres), `o`. */
  glows: FeatureCollection;
}

// Category colours from the research palette, dimmed so the night stays calm.
const CATEGORY = {
  food: '#ff7a3d',
  coffee: '#a8703f',
  shop: '#8b5cf6',
  night: '#ec4aa4',
  fun: '#3f8fe0',
  play: '#22b268',
  events: '#f6c53c',
  service: '#6b7a90',
} as const;

const NIGHT_BODY = '#181b22';
const lit = (color: string, k = 0.3): string => mix(color, NIGHT_BODY, k);

const PLANET_COLOURS = ['#f2b45a', '#d9774b', '#5fa8e6', '#c96f4a', '#e8c98a', '#89c2d9', '#5b6fd6', '#b9a9e0', '#e57b9b'];

let cached: BaseScene | null = null;

export function buildNibiruScene(): BaseScene {
  if (cached) return cached;
  const p = projector(NIBIRU_CENTER);
  const fills: PolygonFeature[] = [];
  const lines: LineFeature[] = [];
  const dashes: LineFeature[] = [];
  const solids: PolygonFeature[] = [];
  const glows: PointFeature[] = [];

  const fill = (points: XY[], color: string, z: number): void => {
    fills.push(p.polygon(points, { color, z }));
  };
  const line = (points: XY[], color: string, w: number, z: number, o = 1): void => {
    lines.push(p.line(points, { color, w, z, o }));
  };
  const box = (cx: number, cy: number, w: number, h: number, height: number, color: string, base = 0, rot = 0): void => {
    solids.push(p.polygon(rect(cx, cy, w, h, rot), { color, base, height: base + height }));
  };
  const cylinder = (cx: number, cy: number, r: number, base: number, height: number, color: string, sides = 14): void => {
    solids.push(p.polygon(disc(cx, cy, r, sides), { color, base, height }));
  };
  /** Low-poly sphere: stacked discs. */
  const sphere = (cx: number, cy: number, r: number, color: string, lift = 0, slices = 5, half = false): void => {
    const from = half ? 0 : -slices;
    for (let i = from; i < slices; i++) {
      const z0 = (i / slices) * r;
      const z1 = ((i + 1) / slices) * r;
      const mid = (z0 + z1) / 2;
      const rr = Math.sqrt(Math.max(0.01, r * r - mid * mid));
      const shade = mix(color, '#ffffff', Math.max(0, i / slices) * 0.18);
      solids.push(p.polygon(disc(cx, cy, rr, 14), { color: shade, base: lift + r + z0, height: lift + r + z1 }));
    }
  };
  const glow = (at: XY, color: string, r: number, o: number): void => {
    glows.push(p.dot(at, { color, r, o }));
  };

  // ── surroundings ──────────────────────────────────────────────────
  // Fields west of the sea, the beach and the water.
  fill([[-1600, -1600], [270, -1600], [270, 1600], [-1600, 1600]], NIGHT.field, 0);
  const shore: XY[] = [];
  for (let y = -1600; y <= 1600; y += 100) shore.push([338 + Math.sin(y / 140) * 9 + Math.sin(y / 47) * 3, y]);
  fill([[268, -1600], ...shore, [268, 1600]].reverse() as XY[], NIGHT.sand, 1);
  fill([...shore, [2400, 1600], [2400, -1600]], NIGHT.sea, 1);
  fill([...shore.map(([x, y]): XY => [x + 2, y]), [430, 1600], [430, -1600]], NIGHT.seaShallow, 2);
  line(shore, NIGHT.foam, 3, 3, 0.9);
  line(shore.map(([x, y]): XY => [x + 14 + Math.sin(y / 60) * 4, y]), NIGHT.foam, 1.4, 3, 0.45);

  // Camping, directly north.
  fill(roundedRect(114, 341, 531, 236, 30), NIGHT.camping, 2);
  // Bus stop, parkings and the station to the north-west across the railway.
  fill(roundedRect(-278, 378, 165, 226, 12), NIGHT.asphalt, 2);
  fill(roundedRect(-364, 647, 294, 321, 14), NIGHT.asphalt, 2);
  fill(roundedRect(-659, 492, 284, 257, 14), NIGHT.asphalt, 2);
  for (const [cx, cy, w, h] of [
    [-364, 647, 294, 321],
    [-659, 492, 284, 257],
  ] as const) {
    for (let x = cx - w / 2 + 20; x < cx + w / 2 - 10; x += 24) {
      dashes.push(p.line([[x, cy - h / 2 + 14], [x, cy + h / 2 - 14]], { color: NIGHT.roadLine, w: 6 }));
    }
  }

  // Roads: Henri Coandă (south), Emil Costinescu (east), DN39 (west), the access road.
  const roads: XY[][] = [
    [[-900, -252], [-200, -246], [120, -250], [262, -244], [330, -250]],
    [[256, -260], [252, -60], [258, 120], [250, 480], [262, 900]],
    [[-440, -1400], [-432, -300], [-428, 400], [-436, 1400]],
    [[-428, 300], [-300, 330], [-200, 250], [-160, 200]],
    [[-428, 520], [-505, 492], [-520, 492]],
    [[-300, 330], [-330, 480], [-364, 487]],
  ];
  for (const r of roads) {
    line(r, NIGHT.road, 12, 4);
    line(r, NIGHT.roadLine, 0.6, 5, 0.5);
  }

  // Railway on the west: ballast bed, two rails, sleepers.
  const rail: XY[] = [[-326, -1400], [-320, -300], [-318, 300], [-326, 1400]];
  line(rail, '#1c1f26', 7, 4);
  line(rail.map(([x, y]): XY => [x - 0.9, y]), NIGHT.rail, 0.5, 5);
  line(rail.map(([x, y]): XY => [x + 0.9, y]), NIGHT.rail, 0.5, 5);
  dashes.push(p.line(rail, { color: '#363b46', w: 3.2 }));
  box(-338, -300, 34, 10, 5.4, lit('#6b7a90', 0.55));

  // ── the fenced venue ─────────────────────────────────────────────
  const fence = smooth(
    [
      [-280, 210], [-100, 222], [-20, 168], [100, 122], [205, 98], [240, 40],
      [240, -82], [205, -156], [132, -228], [-10, -220], [-182, -206], [-280, -142], [-296, 40],
    ],
    3,
  );
  fill(fence, NIGHT.ground, 3);
  line([...fence, fence[0]], NIGHT.groundEdge, 6, 6);
  line([...fence, fence[0]], NIGHT.fence, 0.8, 7, 0.7);

  // Lawns.
  const lawns: XY[][] = [
    smooth([[-62, 6], [-4, 12], [18, -6], [24, -44], [-8, -62], [-56, -48], [-70, -18]], 3), // central lawn
    roundedRect(-172, -8, 150, 70, 22), // Planets Museum
    smooth([[-205, 120], [-170, 118], [-150, 68], [-175, 52], [-212, 70]], 3), // ferris wheel lawn
    roundedRect(-194, 160, 60, 58, 10), // beer garden
    smooth([[100, 40], [140, 22], [150, -14], [118, -30], [96, -8]], 3), // by The Essence
    smooth([[-260, -60], [-200, -50], [-190, -130], [-250, -150]], 3), // south-west strip
    smooth([[150, -60], [200, -80], [196, -150], [160, -170], [138, -120]], 3),
  ];
  lawns.forEach((l, i) => fill(l, i % 2 ? NIGHT.lawn : NIGHT.lawnLight, 4));

  // Love Beach: sand inside the south-east corner.
  fill(smooth([[150, -175], [205, -150], [228, -90], [212, -60], [176, -84], [150, -130]], 3), NIGHT.sand, 4);

  // Central plaza paving and the arena floor.
  fill(roundedRect(22, 22, 176, 104, 26), NIGHT.plaza, 5);
  fill(roundedRect(-82, -128, 184, 133, 8), NIGHT.arena, 5);
  // Two round lawns in front of the main stage.
  fill(disc(-112, -98, 23, 28), NIGHT.lawn, 6);
  fill(disc(-38, -98, 23, 28), NIGHT.lawn, 6);
  line([...roundedRect(-82, -128, 184, 133, 8), roundedRect(-82, -128, 184, 133, 8)[0]], NIGHT.fence, 0.7, 7, 0.55);
  // Courts and the roller rink.
  fill(rect(-66, 82, 30, 23), '#24456e', 6);
  fill(rect(-46, 66, 15, 21), '#2e5e5a', 6);
  fill(rect(-28, 64, 15, 21), '#2e5e5a', 6);
  fill(roundedRect(-222, 94, 43, 37, 12), '#3a2f63', 6);

  // Promenade along the north and the walkways of the router graph.
  const promenade: XY[] = [[-150, 170], [-92, 142], [-40, 120], [25, 104], [85, 76], [128, 50], [150, 36]];
  line(promenade, NIGHT.promenade, 13, 8);
  const graph = walkGraphOf('nibiru');
  for (const [a, b] of graph.edges) line([graph.points[a], graph.points[b]], NIGHT.path, 6, 9);
  // A faint centre line so paths read as paths from up high.
  for (const [a, b] of graph.edges) line([graph.points[a], graph.points[b]], '#4c5180', 0.8, 10, 0.55);

  // Go-kart track in the amusement park.
  const kart = smooth([[-140, 188], [-98, 192], [-96, 210], [-138, 212]], 3);
  line([...kart, kart[0]], '#2d2a48', 5, 9);
  line([...kart, kart[0]], '#f2a133', 0.5, 10, 0.6);

  // ── buildings ────────────────────────────────────────────────────
  const rand = mulberry32(20260712);
  const near = (pt: XY, margin: number): boolean =>
    graph.edges.some(([a, b]) => distanceToSegment(pt, graph.points[a], graph.points[b]) < margin);

  // Food row along the north promenade: kiosks just outside the path.
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const seg = t < 0.5 ? 0 : 1;
    const k = seg === 0 ? t * 2 : (t - 0.5) * 2;
    const a: XY = seg === 0 ? [-40, 134] : [25, 112];
    const b: XY = seg === 0 ? [25, 112] : [88, 86];
    const x = a[0] + (b[0] - a[0]) * k;
    const y = a[1] + (b[1] - a[1]) * k + 7;
    const rot = (Math.atan2(b[1] - a[1], b[0] - a[0]) * -180) / Math.PI;
    const color = [CATEGORY.food, CATEGORY.coffee, CATEGORY.food, CATEGORY.night][i % 4];
    box(x, y, 10, 8, 3.4, lit(color, 0.38), 0, rot);
    box(x, y - 3.4, 10, 1.4, 0.4, color, 3.4, rot); // lit awning
  }

  // Central cluster of shops and food units, scattered but off the paths.
  let placed = 0;
  for (let tries = 0; tries < 400 && placed < 46; tries++) {
    const x = -48 + rand() * 140;
    const y = -4 + rand() * 60;
    const w = 5 + rand() * 8;
    const h = 5 + rand() * 6;
    if (near([x, y], Math.max(w, h) / 2 + 3.5)) continue;
    if (Math.hypot(x - 26, y - 16) < 14) continue;
    const tall = rand() < 0.12;
    const cat = [CATEGORY.food, CATEGORY.shop, CATEGORY.food, CATEGORY.coffee, CATEGORY.night, CATEGORY.fun][Math.floor(rand() * 6)];
    box(x, y, w, h, tall ? 6.4 : 3.2 + rand() * 0.4, lit(cat, 0.42), 0, (rand() - 0.5) * 8);
    placed++;
  }

  // East food strip, Beer Garden food and bars.
  for (let i = 0; i < 8; i++) {
    const k = i / 7;
    box(98 + 15 * k, 15 - 77 * k, 9, 7, 3.4, lit(i % 2 ? CATEGORY.food : CATEGORY.coffee, 0.4), 0, -10);
  }
  for (let i = 0; i < 7; i++) box(-226 + i * 9, 190, 7, 6, 3.2, lit(CATEGORY.food, 0.4));
  // Beer Garden long tables.
  for (let i = 0; i < 6; i++) box(-196, 140 + i * 8, 30, 1.6, 0.9, '#5a4630');
  const bars: XY[] = [
    [-184, 181], [-214, 161], [-93, 158], [-52, 137], [-53, 98], [-138, 66], [-94, 51], [128, 60],
    [39, 5], [158, -14], [-89, -30], [-95, -95], [82, -95], [120, -122],
  ];
  for (const [x, y] of bars) {
    if (near([x, y], 7)) continue;
    box(x, y, 9, 7, 3.6, lit(CATEGORY.night, 0.35));
  }
  // VIP bar and Ultra VIP deck inside the arena, the premium lounge.
  box(-17, -142, 18, 22, 3.6, lit(CATEGORY.events, 0.45));
  box(-118, -120, 23, 27, 6.4, lit(CATEGORY.night, 0.55));
  box(-124, -78, 18, 18, 4.2, lit(CATEGORY.shop, 0.5));

  // Mina Square (tallest block in the centre), The Fool, Hype Play, the LIDL store.
  box(36, -45, 22, 42, 10, '#22262f');
  box(36, -45, 23, 43, 0.6, '#3a404c', 10);
  box(30, -82, 30, 22, 6.4, lit(CATEGORY.events, 0.5));
  box(38, -168, 58, 96, 9.6, lit(CATEGORY.play, 0.55));
  box(38, -168, 40, 70, 3.2, lit(CATEGORY.play, 0.25), 9.6);
  box(212, -22, 42, 36, 6.4, lit('#3f8fe0', 0.5));
  // Zip-line towers.
  box(-69, -22, 5, 5, 18, '#34306a');
  box(-115, 58, 5, 5, 18, '#34306a');
  line([[-69, -22], [-115, 58]], '#8f86d8', 0.5, 11, 0.6);

  // Services: toilets, medical, top-up booths, help desk.
  box(-230, 172, 20, 24, 3.2, lit('#12b6c9', 0.45));
  box(110, 86, 20, 14, 3.2, lit('#12b6c9', 0.45));
  box(-262, 115, 38, 40, 4.2, '#3b3850');
  box(-262, 115, 38, 3, 0.4, '#ef4646', 4.2);
  box(104, -195, 4, 6, 3, '#ef4646');
  box(161, -50, 4, 6, 3, lit(CATEGORY.service, 0.2));
  for (const [x, y] of [[-152, 214], [105, 70], [166, -41], [-74, -55], [107, -150]] as XY[]) {
    if (near([x, y], 4)) continue;
    box(x, y, 6, 4, 2.6, lit(CATEGORY.events, 0.3));
  }

  // ── landmarks ────────────────────────────────────────────────────
  // Ferris wheel: a vertical ring of rim segments and gondolas on two stepped legs.
  {
    const cx = -158;
    const cy = 94;
    const hub = 22;
    const r = 18;
    const rim = 40;
    for (let i = 0; i < rim; i++) {
      const a = (i / rim) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = hub + Math.sin(a) * r;
      box(x, cy, 1.6, 0.8, 1.2, '#b8a7ff', z - 0.6);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = hub + Math.sin(a) * r - 2.6;
      box(x, cy, 2.2, 2.2, 2, PLANET_COLOURS[i % PLANET_COLOURS.length], Math.max(0.2, z));
    }
    cylinder(cx, cy, 1.4, hub - 1.4, hub + 1.4, '#ffd6f5', 10);
    for (let s = 0; s < 6; s++) {
      const k = s / 6;
      const spread = 9 * (1 - k);
      box(cx - spread, cy, 1.4, 1.6, hub / 6, '#5f57a8', (hub * s) / 6);
      box(cx + spread, cy, 1.4, 1.6, hub / 6, '#5f57a8', (hub * s) / 6);
    }
    glow([cx, cy], '#b8a7ff', 34, 0.2);
  }

  // Planets Museum: coloured spheres scattered over the west lawn.
  const planets: [number, number, number][] = [
    [-228, -2, 6.5], [-205, 18, 3.4], [-196, -22, 5], [-176, 6, 2.6], [-164, -28, 4.2], [-150, 14, 3],
    [-140, -12, 2.2], [-126, 6, 3.8], [-214, -30, 2.4], [-186, 26, 2], [-118, -26, 2.6], [-236, 22, 3],
  ];
  planets.forEach(([x, y, r], i) => {
    sphere(x, y, r, PLANET_COLOURS[i % PLANET_COLOURS.length], 0.2, r > 4 ? 5 : 4);
    if (i === 0) cylinder(x, y, r * 1.7, r + 0.9, r + 1.2, '#e8c98a', 22); // a ringed one
  });
  glow([-175, -6], '#5b6fd6', 70, 0.14);

  // Two pink domes on the central lawn, either side of the Portal.
  sphere(-32, -14, 6, '#f353e6', -6, 4, true);
  sphere(7, -29, 6, '#f353e6', -6, 4, true);
  glow([-32, -14], '#f353e6', 14, 0.25);
  glow([7, -29], '#f353e6', 14, 0.25);

  // Amusement park rides.
  cylinder(-107, 167, 1.6, 0, 32, '#7d74c9', 8);
  cylinder(-107, 167, 6, 18, 19.4, '#ff9f0a', 16);
  cylinder(-121, 174, 1, 0, 13, '#7d74c9', 6);
  box(-121, 174, 10, 2, 2, '#ff2d78', 9);
  cylinder(-94, 186, 7, 2.6, 4, '#64d2ff', 18);
  cylinder(-94, 186, 1.6, 0, 2.6, '#5f57a8', 8);
  glow([-108, 180], '#ff9f0a', 36, 0.16);

  // Brand-free totems.
  for (const [x, y, c] of [[-143, 123, '#ff5a2a'], [-85, 66, '#22d3ee'], [46, -114, '#22b268']] as [number, number, string][]) {
    box(x, y, 2, 2, 9, '#22262f');
    box(x, y, 2.2, 2.2, 2.4, c, 9);
  }

  // Low-poly trees along the walkways and the fence.
  const tree = (x: number, y: number, s: number): void => {
    cylinder(x, y, 0.35 * s, 0, 1.4 * s, '#3a2c34', 5);
    cylinder(x, y, 2.3 * s, 1.2 * s, 3.4 * s, '#1d5a3a', 6);
    cylinder(x, y, 1.4 * s, 3.4 * s, 5.4 * s, '#277048', 6);
  };
  let trees = 0;
  for (const [a, b] of graph.edges) {
    const pa = graph.points[a];
    const pb = graph.points[b];
    const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const nx = -(pb[1] - pa[1]) / len;
    const ny = (pb[0] - pa[0]) / len;
    for (let d = 10; d < len - 8 && trees < 120; d += 22) {
      const t = d / len;
      const side = rand() < 0.5 ? -1 : 1;
      const x = pa[0] + (pb[0] - pa[0]) * t + nx * 6.5 * side;
      const y = pa[1] + (pb[1] - pa[1]) * t + ny * 6.5 * side;
      if (y > -60 && y < 60 && x > -50 && x < 100) continue; // keep the plaza open
      if (x > -174 && x < 10 && y > -194 && y < -61) continue; // and the arena
      if (near([x, y], 4.5)) continue;
      tree(x, y, 0.8 + rand() * 0.5);
      trees++;
    }
  }
  for (let i = 0; i < fence.length; i += 3) {
    const [x, y] = fence[i];
    const k = 0.93;
    if (rand() < 0.35) continue;
    tree(x * k, y * k, 0.9 + rand() * 0.4);
  }

  // Camping: rows of small tents with aisles.
  for (let gx = -130; gx <= 360; gx += 14) {
    if (Math.abs((gx + 130) % 70) < 14) continue;
    for (let gy = 245; gy <= 440; gy += 11) {
      if (rand() < 0.3) continue;
      const hue = ['#3d5afe', '#ff6f61', '#ffd166', '#06d6a0', '#8338ec', '#ef476f'][Math.floor(rand() * 6)];
      box(gx + rand() * 4, gy + rand() * 3, 3.2, 2.6, 1.3 + rand() * 0.4, lit(hue, 0.5), 0, rand() * 30);
    }
  }
  glow([114, 341], '#3d5afe', 120, 0.08);

  // Warm light pools that make the plaza and the promenade read as alive.
  glow([24, 24], '#ff9a5a', 70, 0.13);
  glow([24, 112], '#ff7a3d', 50, 0.12);
  glow([100, -20], '#ff7a3d', 40, 0.1);
  glow([-196, 162], '#f6c53c', 40, 0.12);
  glow([-82, -110], '#ff2d78', 90, 0.08);

  cached = {
    fills: collection(fills),
    lines: collection(lines),
    dashes: collection(dashes),
    solids: collection(solids),
    glows: collection(glows),
  };
  return cached;
}
