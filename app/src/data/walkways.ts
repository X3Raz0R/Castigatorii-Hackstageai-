/**
 * Walkable paths and the router.
 *
 * Nibiru has a hand-built graph: nodes at portals, stage fronts and junctions,
 * edges along the paths the map draws. `routeBetween` snaps both ends onto the
 * nearest path and runs A* between them.
 *
 * The graph maths works in plain metres (x east, y north) so it can be tested
 * without any map projection.
 */
import type { LngLat } from '@shared/contracts';
import { haversine, lngLatToMetres, metresToLngLat } from '@/lib/geo';
import { NIBIRU_CENTER, NIBIRU_ID } from './venues';

// ───────────────────────────── pure graph ────────────────────────────

/** A point in metres: [east, north]. */
export type Pt = [number, number];

export interface WalkGraph {
  ids: string[];
  points: Pt[];
  /** Pairs of node indexes; walkable both ways. */
  edges: [number, number][];
  /** Neighbour indexes per node. */
  adjacency: number[][];
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function buildGraph(nodes: Record<string, Pt>, links: [string, string][]): WalkGraph {
  const ids = Object.keys(nodes);
  const index = new Map(ids.map((id, i) => [id, i]));
  const points = ids.map((id) => nodes[id]);
  const adjacency: number[][] = ids.map(() => []);
  const edges: [number, number][] = [];
  for (const [from, to] of links) {
    const a = index.get(from);
    const b = index.get(to);
    if (a === undefined || b === undefined) throw new Error(`walkway links unknown node: ${from} – ${to}`);
    if (a === b || adjacency[a].includes(b)) continue;
    adjacency[a].push(b);
    adjacency[b].push(a);
    edges.push([a, b]);
  }
  return { ids, points, edges, adjacency };
}

/**
 * A* over node indexes with straight-line distance as the heuristic (admissible,
 * because edges are straight). Returns the node indexes from `start` to `goal`,
 * or null when they are not connected.
 */
export function astar(
  points: Pt[],
  adjacency: number[][],
  start: number,
  goal: number,
): number[] | null {
  if (start === goal) return [start];
  const g = new Array<number>(points.length).fill(Infinity);
  const f = new Array<number>(points.length).fill(Infinity);
  const cameFrom = new Array<number>(points.length).fill(-1);
  const closed = new Array<boolean>(points.length).fill(false);
  const open: number[] = [start];
  g[start] = 0;
  f[start] = dist(points[start], points[goal]);

  while (open.length > 0) {
    // The graphs are a few dozen nodes: a linear scan beats a heap here.
    let best = 0;
    for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[best]]) best = i;
    const current = open[best];
    if (current === goal) {
      const path = [goal];
      let at = goal;
      while (cameFrom[at] !== -1) {
        at = cameFrom[at];
        path.push(at);
      }
      return path.reverse();
    }
    open.splice(best, 1);
    closed[current] = true;
    for (const next of adjacency[current]) {
      if (closed[next]) continue;
      const tentative = g[current] + dist(points[current], points[next]);
      if (tentative >= g[next]) continue;
      cameFrom[next] = current;
      g[next] = tentative;
      f[next] = tentative + dist(points[next], points[goal]);
      if (!open.includes(next)) open.push(next);
    }
  }
  return null;
}

interface Snap {
  point: Pt;
  edge: number;
  distance: number;
}

/** Closest point on any edge of the graph. */
function snapToGraph(graph: WalkGraph, p: Pt): Snap | null {
  let best: Snap | null = null;
  graph.edges.forEach(([ia, ib], edge) => {
    const a = graph.points[ia];
    const b = graph.points[ib];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    const point: Pt = [a[0] + dx * t, a[1] + dy * t];
    const distance = dist(p, point);
    if (!best || distance < best.distance) best = { point, edge, distance };
  });
  return best;
}

/** Below this the two ends are in sight of each other: walk straight. */
const DIRECT_M = 22;
const SAME_POINT_M = 0.5;

/**
 * Walking polyline from `from` to `to`: straight onto the nearest path, along
 * the graph, straight off it again. Falls back to a straight line when the
 * graph is empty or the two snaps are not connected.
 */
export function routeOnGraph(graph: WalkGraph, from: Pt, to: Pt): Pt[] {
  if (graph.edges.length === 0 || dist(from, to) < DIRECT_M) return [from, to];
  const a = snapToGraph(graph, from);
  const b = snapToGraph(graph, to);
  if (!a || !b) return [from, to];

  // Two temporary nodes (the snapped ends), each joined to the ends of its edge.
  const points = [...graph.points, a.point, b.point];
  const adjacency = graph.adjacency.map((n) => [...n]);
  const start = points.length - 2;
  const goal = points.length - 1;
  adjacency.push([], []);
  const join = (i: number, j: number): void => {
    adjacency[i].push(j);
    adjacency[j].push(i);
  };
  join(start, graph.edges[a.edge][0]);
  join(start, graph.edges[a.edge][1]);
  join(goal, graph.edges[b.edge][0]);
  join(goal, graph.edges[b.edge][1]);
  if (a.edge === b.edge) join(start, goal);

  const nodePath = astar(points, adjacency, start, goal);
  if (!nodePath) return [from, to];

  const out: Pt[] = [from];
  for (const p of [...nodePath.map((i) => points[i]), to]) {
    if (dist(out[out.length - 1], p) > SAME_POINT_M) out.push(p);
  }
  return out.length >= 2 ? out : [from, to];
}

/** Length of a metre polyline. */
export function polylineLength(points: Pt[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  return total;
}

// ───────────────────────────── Nibiru graph ──────────────────────────

// Metres east/north of the venue centre. Portals and stage fronts sit exactly on
// nodes (see gates.ts / stages.ts), so routes end on a path.
const NIBIRU_NODES: Record<string, Pt> = {
  tokyo: [-145, 183], // north-west entrance
  tokyoIn: [-132, 160],
  gardenGate: [-156, 138],
  gardenFront: [-202, 132.5],
  wheel: [-132, 100],
  prom1: [-92, 140],
  prom2: [-40, 116],
  foodRow: [25, 100],
  prom4: [85, 72],
  lumoBar: [128, 48],
  essenceFront: [163, 36],
  plaza: [26, 16], // Berlin, central plaza
  plazaWest: [-50, 30],
  west: [-108, 44],
  lumo: [-150, 42], // planet portals, around the museum lawn
  vantor: [-182, -12],
  orbita: [-214, -64],
  museum: [-146, -12],
  lawn: [-12, -24],
  arenaGate: [-89, -52], // the arena's one entrance
  arenaIn: [-78, -80],
  mainFront: [-50.1, -149.3],
  east1: [80, 10],
  spaceFront: [63.5, -46],
  east2: [88, -62],
  fool: [48, -108],
  southEast: [95, -132],
  seoul: [150, -100],
  beachGate: [238, -92],
  beach: [286, -70], // boardwalk on the sand
  beachSouth: [284, -160],
  beachNorth: [290, 60],
  rioIn: [80, -180],
  rio: [77, -207], // south entrance
};

const NIBIRU_LINKS: [string, string][] = [
  ['tokyo', 'tokyoIn'],
  ['tokyoIn', 'gardenGate'],
  ['gardenGate', 'gardenFront'],
  ['tokyoIn', 'prom1'],
  ['tokyoIn', 'wheel'],
  ['gardenGate', 'wheel'],
  ['prom1', 'wheel'],
  ['wheel', 'west'],
  ['wheel', 'lumo'],
  ['prom1', 'prom2'],
  ['prom2', 'foodRow'],
  ['foodRow', 'prom4'],
  ['prom4', 'lumoBar'],
  ['lumoBar', 'essenceFront'],
  ['prom2', 'plazaWest'],
  ['foodRow', 'plaza'],
  ['plazaWest', 'plaza'],
  ['plazaWest', 'west'],
  ['west', 'lumo'],
  ['lumo', 'museum'],
  ['museum', 'vantor'],
  ['vantor', 'orbita'],
  ['west', 'arenaGate'],
  ['museum', 'arenaGate'],
  ['orbita', 'arenaGate'],
  ['plaza', 'lawn'],
  ['plazaWest', 'lawn'],
  ['lawn', 'arenaGate'],
  ['arenaGate', 'arenaIn'],
  ['arenaIn', 'mainFront'],
  ['plaza', 'east1'],
  ['east1', 'lumoBar'],
  ['east1', 'spaceFront'],
  ['east1', 'east2'],
  ['spaceFront', 'east2'],
  ['east2', 'fool'],
  ['lawn', 'fool'],
  ['fool', 'southEast'],
  ['east2', 'southEast'],
  ['east2', 'seoul'],
  ['southEast', 'seoul'],
  ['essenceFront', 'seoul'],
  ['seoul', 'beachGate'],
  ['beachGate', 'beach'],
  ['beach', 'beachSouth'],
  ['beach', 'beachNorth'],
  ['southEast', 'rioIn'],
  ['rioIn', 'rio'],
];

const graphs: Record<string, WalkGraph> = {
  [NIBIRU_ID]: buildGraph(NIBIRU_NODES, NIBIRU_LINKS),
};

const EMPTY_GRAPH: WalkGraph = { ids: [], points: [], edges: [], adjacency: [] };

/** The walkway graph of a venue in metres from its centre; empty when it has none. */
export function walkGraphOf(venueId: string): WalkGraph {
  return graphs[venueId] ?? EMPTY_GRAPH;
}

// ───────────────────────────── public API ────────────────────────────

export interface Walkway {
  id: string;
  venueId: string;
  /** Polyline, in walking order. */
  path: LngLat[];
}

/** One straight segment per graph edge — exactly what the router can walk. */
export const walkways: Walkway[] = Object.entries(graphs).flatMap(([venueId, graph]) =>
  graph.edges.map(([a, b]) => ({
    id: `${graph.ids[a]}-${graph.ids[b]}`,
    venueId,
    path: [graph.points[a], graph.points[b]].map(([east, north]) =>
      metresToLngLat(NIBIRU_CENTER, east, north),
    ),
  })),
);

export function walkwaysOf(venueId: string): Walkway[] {
  return walkways.filter((w) => w.venueId === venueId);
}

/** Polyline to walk from `from` to `to` inside a venue. */
export function routeBetween(venueId: string, from: LngLat, to: LngLat): LngLat[] {
  const graph = walkGraphOf(venueId);
  if (graph.edges.length === 0) return [from, to];
  const origin = NIBIRU_CENTER;
  const a = lngLatToMetres(origin, from);
  const b = lngLatToMetres(origin, to);
  const path = routeOnGraph(graph, [a.east, a.north], [b.east, b.north]);
  // Keep the exact end points rather than their round trip through metres.
  return path.map((p, i) =>
    i === 0 ? from : i === path.length - 1 ? to : metresToLngLat(origin, p[0], p[1]),
  );
}

/** Length of a polyline in metres. */
export function pathLength(path: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += haversine(path[i - 1], path[i]);
  return total;
}
