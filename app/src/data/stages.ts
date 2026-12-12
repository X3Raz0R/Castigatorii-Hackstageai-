import { rooms } from '@shared/contracts';
import type { LngLat, Pov, Stage } from '@shared/contracts';
import { metresToLngLat, rectFootprint } from '@/lib/geo';
import { NIBIRU_CENTER, NIBIRU_ID } from './venues';

/** Real positions, from docs/nibiru/places.json. */
interface StageSpec {
  id: string;
  name: string;
  color: string;
  /** Metres from the centre. */
  east: number;
  north: number;
  /** Length of the face the crowd looks at, metres. */
  width: number;
  /** Front to back. */
  depth: number;
  /** Compass bearing the stage faces (where the crowd stands), degrees clockwise from north. */
  facing: number;
  /** Taller than in reality, so it reads from the air. */
  height: number;
}

const specs: StageSpec[] = [
  { id: 'main', name: 'NIBIRU Arena', color: '#EC93C1', east: -70, north: -166, width: 66, depth: 21, facing: 20, height: 38 },
  { id: 'essence', name: 'NIBIRU Central Stage', color: '#93ECCD', east: 179, north: 36, width: 46, depth: 19, facing: 235, height: 30 },
  { id: 'garden', name: 'Beer Garden', color: '#ECB393', east: -202, north: 131, width: 18, depth: 9, facing: 20, height: 14 },
  { id: 'space', name: 'NIBIRU Space Theater', color: '#A7EC93', east: 52, north: -48, width: 39, depth: 4, facing: 110, height: 20 },
  // Which way it faces is not published.
  { id: 'fool', name: 'The Fool', color: '#9993EC', east: 40, north: -83, width: 26, depth: 13, facing: 20, height: 13 },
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
