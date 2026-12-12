/**
 * 3D stand-ins for the things you can tap: stages (black box, lit face in the
 * stage colour) and gates (an arch in the gate colour). Built from the same
 * data the markers use, for whichever venue is on screen.
 */
import type { FeatureCollection } from 'geojson';
import type { Gate, Stage } from '@shared/contracts';
import { gatesOf, stagesOf, venueOrigin } from '@/data';
import { lngLatToMetres } from '@/lib/geo';
import { collection, disc, mix, projector, rect } from './geometry';
import type { PointFeature, PolygonFeature, Projector, XY } from './geometry';

export interface PoiScene {
  /** Polygons with `color`, `base`, `height` for one fill-extrusion layer. */
  solids: FeatureCollection;
  /** Points with `color`, `r` (metres), `o` (opacity) for the ground glow. */
  glows: FeatureCollection;
}

const STAGE_BODY = '#0c0d11';
const STAGE_WING = '#1a1c23';
const STAGE_DECK = '#23262f';

function gateSize(gate: Gate): { span: number; pillar: number; height: number } {
  return gate.kind === 'custom' ? { span: 4.2, pillar: 1.3, height: 9 } : { span: 2.6, pillar: 0.9, height: 5.6 };
}

/** How high above the ground a gate's marker should float, in metres. */
export function gateLift(gate: Gate): number {
  return gateSize(gate).height + 1.5;
}

/** How high above the ground a stage's marker should float, in metres. */
export function stageLift(stage: Stage): number {
  return stage.height + 3;
}

function solid(p: Projector, points: XY[], color: string, base: number, height: number): PolygonFeature {
  return p.polygon(points, { color, base, height });
}

function stageParts(p: Projector, stage: Stage, corners: XY[], solids: PolygonFeature[], glows: PointFeature[]): void {
  // Footprint order (data/stages.ts): back-left, back-right, front-right, front-left.
  const [bl, br, fr, fl] = corners;
  const width = Math.hypot(br[0] - bl[0], br[1] - bl[1]);
  const depth = Math.hypot(fr[0] - br[0], fr[1] - br[1]);
  if (width < 0.5 || depth < 0.5) return;
  const u: XY = [(br[0] - bl[0]) / width, (br[1] - bl[1]) / width]; // along the face
  const n: XY = [(fr[0] - br[0]) / depth, (fr[1] - br[1]) / depth]; // towards the crowd
  const h = stage.height;
  const at = (origin: XY, along: number, out: number): XY => [
    origin[0] + u[0] * along + n[0] * out,
    origin[1] + u[1] * along + n[1] * out,
  ];

  solids.push(solid(p, [bl, br, fr, fl], STAGE_BODY, 0, h));

  // The lit face: a thin slab standing just in front of the black box.
  const inset = width * 0.12;
  solids.push(
    solid(p, [at(fl, inset, 0), at(fl, width - inset, 0), at(fl, width - inset, 0.7), at(fl, inset, 0.7)], stage.color, h * 0.16, h * 0.86),
  );

  // Speaker wings left and right of the face.
  const wing = Math.max(1, width * 0.09);
  const wingOut = Math.min(2.2, depth * 0.25);
  solids.push(solid(p, [at(fl, 0, 0), at(fl, wing, 0), at(fl, wing, wingOut), at(fl, 0, wingOut)], STAGE_WING, 0, h * 0.94));
  solids.push(
    solid(p, [at(fl, width - wing, 0), at(fl, width, 0), at(fl, width, wingOut), at(fl, width - wing, wingOut)], STAGE_WING, 0, h * 0.94),
  );

  // Roof with an overhang, tinted so the stage keeps its colour seen from above.
  const overhang = Math.min(3, depth * 0.3);
  solids.push(
    solid(p, [bl, br, at(fl, width, overhang), at(fl, 0, overhang)], mix(stage.color, STAGE_BODY, 0.74), h, h + Math.max(0.5, h * 0.05)),
  );
  // A bright lip along the front edge of the roof.
  solids.push(
    solid(
      p,
      [at(fl, 0, overhang), at(fl, width, overhang), at(fl, width, overhang + 0.6), at(fl, 0, overhang + 0.6)],
      stage.color,
      h - 0.3,
      h + Math.max(0.7, h * 0.07),
    ),
  );

  // Low deck the artists walk out on.
  const deck = Math.min(6, depth * 0.35);
  solids.push(solid(p, [at(fl, wing, 0), at(fl, width - wing, 0), at(fl, width - wing, deck), at(fl, wing, deck)], STAGE_DECK, 0, Math.min(1.4, h * 0.12)));

  // Light spilling onto the crowd.
  glows.push(p.dot(at(fl, width / 2, width * 0.3), { color: stage.color, r: Math.max(10, width * 0.75), o: 0.34 }));
  glows.push(p.dot(at(fl, width / 2, width * 0.12), { color: stage.color, r: Math.max(5, width * 0.32), o: 0.4 }));
}

function gateParts(p: Projector, gate: Gate, centre: XY, solids: PolygonFeature[], glows: PointFeature[]): void {
  const { span, pillar, height } = gateSize(gate);
  const [cx, cy] = centre;
  const custom = gate.kind === 'custom';

  if (custom) {
    // A round plinth and a glowing pane: the Portal screen.
    solids.push(solid(p, disc(cx, cy, span + 2.4, 18), '#262a33', 0, 0.35));
    solids.push(solid(p, rect(cx, cy, span * 2 - pillar, 0.3), mix(gate.color, '#ffffff', 0.38), 0.5, height - pillar - 0.2));
  }
  solids.push(solid(p, rect(cx - span, cy, pillar, pillar), gate.color, 0, height));
  solids.push(solid(p, rect(cx + span, cy, pillar, pillar), gate.color, 0, height));
  solids.push(solid(p, rect(cx, cy, span * 2 + pillar, pillar), gate.color, height - pillar, height));

  glows.push(p.dot([cx, cy - 1], { color: gate.color, r: custom ? 17 : 9, o: custom ? 0.42 : 0.3 }));
}

export function buildPoiScene(venueId: string): PoiScene {
  const origin = venueOrigin(venueId);
  const p = projector(origin);
  const toXY = (lngLat: [number, number]): XY => {
    const m = lngLatToMetres(origin, lngLat);
    return [m.east, m.north];
  };
  const solids: PolygonFeature[] = [];
  const glows: PointFeature[] = [];

  for (const stage of stagesOf(venueId)) {
    if (stage.footprint.length < 4) continue;
    stageParts(p, stage, stage.footprint.slice(0, 4).map(toXY), solids, glows);
  }
  for (const gate of gatesOf(venueId)) gateParts(p, gate, toXY(gate.position), solids, glows);

  return { solids: collection(solids), glows: collection(glows) };
}
