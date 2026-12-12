import { rooms } from '@shared/contracts';
import type { LngLat, Pov, Stage } from '@shared/contracts';
import { metresToLngLat, rectFootprint } from '@/lib/geo';
import { NIBIRU_CENTER, NIBIRU_ID } from './venues';

interface StageSpec {
  id: string;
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

// Positions and sizes: docs/venue-research.md §3 (official map GeoJSON).
const specs: StageSpec[] = [
  // Arena main stage: south side of the arena. The real one faces due north; ours is turned a
  // little towards the sea so the opening view looks at its front.
  { id: 'main', name: 'Scena Galaxia', color: '#EC93C1', east: -70, north: -166, width: 66, depth: 34, facing: 50, height: 30 },
  // Central Stage: east side by the sea, facing west onto the promenade.
  { id: 'essence', name: 'The Essence', color: '#93ECCD', east: 184, north: 36, width: 44, depth: 24, facing: 270, height: 18 },
  // Beer Garden stage: small, plays into the garden to its north.
  { id: 'garden', name: 'Beer Garden', color: '#ECB393', east: -202, north: 119, width: 16, depth: 9, facing: 0, height: 8 },
  // Outdoor screen east of the central block, seats in front of it.
  { id: 'space', name: 'Space Theater', color: '#A7EC93', east: 52, north: -46, width: 30, depth: 5, facing: 90, height: 14 },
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
  const position = metresToLngLat(NIBIRU_CENTER, spec.east, spec.north);
  return {
    id: spec.id,
    venueId: NIBIRU_ID,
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

export function stageById(id: string): Stage | undefined {
  return stages.find((s) => s.id === id);
}

export function stagesOf(venueId: string = NIBIRU_ID): Stage[] {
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
    NIBIRU_CENTER,
    spec.east + reach * Math.sin(θ),
    spec.north + reach * Math.cos(θ),
  );
}
