import { rooms } from '@shared/contracts';
import type { LngLat, Pov, Stage } from '@shared/contracts';
import { metresToLngLat, rectFootprint } from '@/lib/geo';
import { HACKSTAGE_ID, NIBIRU_ID, activeVenueId, registerRebuilder, venueOrigin } from './venues';

interface StageSpec {
  id: string;
  venueId: string;
  name: string;
  color: string;
  /** Metres from the venue centre. */
  east: number;
  north: number;
  /** Length of the face the crowd looks at, in metres. */
  width: number;
  /** Front to back, in metres. */
  depth: number;
  /** Compass bearing the stage faces (where the crowd stands), degrees clockwise from north. */
  facing: number;
  height: number;
}

// Nibiru positions and sizes: docs/venue-research.md §3 (official map GeoJSON).
// Which map stage carries which festival name is the research file's best guess.
const specs: StageSpec[] = [
  // Arena main stage: south side of the arena, facing north onto the two round lawns.
  { id: 'main', venueId: NIBIRU_ID, name: 'Main Stage', color: '#FF2D78', east: -70, north: -166, width: 66, depth: 41, facing: 0, height: 22 },
  // Central Stage: east side by the sea, facing west onto the promenade.
  { id: 'essence', venueId: NIBIRU_ID, name: 'The Essence', color: '#22D3EE', east: 179, north: 36, width: 48, depth: 41, facing: 270, height: 16 },
  // Beer Garden stage: small, plays into the garden to its north.
  { id: 'garden', venueId: NIBIRU_ID, name: 'Beer Garden', color: '#F6C53C', east: -202, north: 131, width: 13, depth: 10, facing: 0, height: 7 },
  // Outdoor screen east of the central block, seats in front of it.
  { id: 'space', venueId: NIBIRU_ID, name: 'Space Theater', color: '#A78BFA', east: 52, north: -46, width: 34, depth: 6, facing: 90, height: 11 },
  // Hackstage: invented spots 20–60 m from wherever the hall is, so a route is a short real walk.
  { id: 'hs-main', venueId: HACKSTAGE_ID, name: 'Hackstage Main', color: '#FF2D78', east: 30, north: 38, width: 14, depth: 8, facing: 205, height: 7 },
  { id: 'hs-demo', venueId: HACKSTAGE_ID, name: 'Demo Stage', color: '#22D3EE', east: -46, north: 20, width: 11, depth: 7, facing: 110, height: 6 },
];

function povsFor(stageId: string): Pov[] {
  return [
    // A phone running the "stage cam" overlay publishes into this room.
    { id: 'cam1', label: 'Crowd cam', kind: 'live', room: rooms.stagePov(stageId, 'cam1') },
    // No `src`: PovViewer tries public/povs/<stageId>.mp4, then povs/crowd.mp4, and
    // falls back to its canvas stage visual when neither file exists.
    { id: 'wide', label: 'Wide shot', kind: 'recording' },
  ];
}

function build(spec: StageSpec): Stage {
  const position = metresToLngLat(venueOrigin(spec.venueId), spec.east, spec.north);
  return {
    id: spec.id,
    venueId: spec.venueId,
    name: spec.name,
    color: spec.color,
    position,
    // Ring order: back-left, back-right, front-right, front-left, back-left —
    // the map draws the lit face on the edge between points 2 and 3.
    footprint: rectFootprint(position, spec.width, spec.depth, spec.facing),
    height: spec.height,
    povs: povsFor(spec.id),
  };
}

export const stages: Stage[] = specs.map(build);

// Hackstage coordinates follow the anchor; objects are updated in place.
registerRebuilder(() => {
  specs.forEach((spec, i) => {
    if (spec.venueId !== HACKSTAGE_ID) return;
    const next = build(spec);
    stages[i].position = next.position;
    stages[i].footprint = next.footprint;
  });
});

export function stageById(id: string): Stage | undefined {
  return stages.find((s) => s.id === id);
}

export function stagesOf(venueId: string = activeVenueId()): Stage[] {
  return stages.filter((s) => s.venueId === venueId);
}

/** Compass bearing a stage faces, degrees clockwise from north. */
export function stageFacing(id: string): number {
  return specs.find((s) => s.id === id)?.facing ?? 0;
}

/**
 * Where the crowd stands: a point `clearance` metres in front of the lit face.
 * Routes end here rather than in the middle of the stage building.
 */
export function stageFront(id: string, clearance = 9): LngLat | null {
  const spec = specs.find((s) => s.id === id);
  if (!spec) return null;
  const reach = spec.depth / 2 + clearance;
  const θ = (spec.facing * Math.PI) / 180;
  return metresToLngLat(
    venueOrigin(spec.venueId),
    spec.east + reach * Math.sin(θ),
    spec.north + reach * Math.cos(θ),
  );
}
