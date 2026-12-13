/**
 * Walkable paths and the router.
 *
 * The graph is made from the real paths of the site (site.ts): nodes where they
 * meet, plus a spur to every portal and stage front. `routeBetween` snaps both ends onto the
 * nearest path and runs A* between them.
 *
 * The graph maths works in plain metres (x east, y north) so it can be tested
 * without any map projection.
 */
import type { LngLat } from '@shared/contracts';
import { haversine, lngLatToMetres, metresToLngLat } from '@/lib/geo';
import { gates } from './gates';
import { GROUND } from './site';
import { stageFront, stages } from './stages';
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

/** Links the official layout does not draw but people can walk (our reading of the plan). */
const LINKS: { id: string; points: Pt[] }[] = [
  // Through the gap between the shops, over the lawn with the domes, down to the Arena.
  { id: 'alee-tokyo', points: [[-14, 49], [-8, 32], [-6, 16], [-7, 2], [-12, -14], [-14, -38], [-30, -62], [-48, -92], [-63, -147]] },
  { id: 'alee-mina', points: [[-7, 2], [8, -8], [18, -20], [24, -62], [46, -66], [70, -62], [92, -62], [132, -72]] },
  { id: 'alee-arena-est', points: [[-48, -92], [-8, -100], [24, -108], [64, -104], [116, -110]] },
  { id: 'drum-plaja', points: [[78, -205], [66, -232], [92, -268], [118, -302], [138, -335], [166, -365], [213, -411]] },
  { id: 'alee-terase', points: [[-60, 28], [-54, 33], [-32, 37]] },
  { id: 'alee-colt', points: [[118, 52], [106, 46]] },
  { id: 'alee-arena-nord', points: [[-106, -58], [-97, -67], [-70, -66]] },
  { id: 'alee-kepra', points: [[-182, -32], [-158, -38], [-128, -44], [-120, -20], [-121, 5]] },
  // Starts at the mirror portal (gates.ts) and leaves it from behind; move the two together.
  { id: 'alee-oglinda', points: [[-151, 42], [-139, 22], [-141, 0]] },
  { id: 'alee-gard', points: [[-151, 181], [-176, 160], [-197, 146]] },
];
/** Too close to count as two places. */
const MERGE_M = 1.5;
/** A path that ends this close to another one opens onto it. */
const JOIN_M = 14;

/** Cuts every path where another one meets or crosses it, and joins portals and stages to the nearest path. */
function siteGraph(): WalkGraph {
  const lines: Pt[][] = [
    // The promenade above the beach goes on for kilometres: only its first stretch is ours.
    ...GROUND.filter((g) => g.kind === 'path').map((g) => (g.id === 'faleza' ? g.points.slice(0, 4) : g.points) as Pt[]),
    ...LINKS.map((l) => l.points),
  ].map((l) => [...l]);

  const onto = (p: Pt, line: Pt[]): { at: Pt; leg: number; gap: number } => {
    let best = { at: line[0], leg: 0, gap: Infinity };
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const at: Pt = [a[0] + dx * t, a[1] + dy * t];
      const gap = dist(p, at);
      if (gap < best.gap) best = { at, leg: i, gap };
    }
    return best;
  };
  const insert = (line: Pt[], leg: number, p: Pt): void => {
    if (dist(line[leg], p) > MERGE_M && dist(line[leg + 1], p) > MERGE_M) line.splice(leg + 1, 0, p);
  };

  // Ends that stop just short of another path.
  lines.forEach((line, i) => {
    for (const end of [0, line.length - 1]) {
      const p = line[end];
      let best: { line: Pt[]; at: Pt; leg: number; gap: number } | null = null;
      lines.forEach((other, j) => {
        if (i === j) return;
        const hit = onto(p, other);
        if (hit.gap < JOIN_M && (!best || hit.gap < best.gap)) best = { line: other, ...hit };
      });
      const hit = best as { line: Pt[]; at: Pt; leg: number; gap: number } | null;
      if (!hit) continue;
      insert(hit.line, hit.leg, hit.at);
      if (hit.gap > MERGE_M) {
        if (end === 0) line.unshift(hit.at);
        else line.push(hit.at);
      }
    }
  });
  // Crossings.
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      for (let a = 0; a < lines[i].length - 1; a++) {
        for (let b = 0; b < lines[j].length - 1; b++) {
          const at = crossing(lines[i][a], lines[i][a + 1], lines[j][b], lines[j][b + 1]);
          if (!at) continue;
          insert(lines[i], a, at);
          insert(lines[j], b, at);
        }
      }
    }
  }
  // A spur to everything a route can end at.
  const ends: Pt[] = [
    ...gates.map((g) => g.position),
    ...stages.map((s) => stageFront(s.id) as LngLat),
  ].map((p) => {
    const m = lngLatToMetres(NIBIRU_CENTER, p);
    return [m.east, m.north];
  });
  for (const p of ends) {
    const best = lines.map((line) => ({ line, ...onto(p, line) })).reduce((a, b) => (b.gap < a.gap ? b : a));
    insert(best.line, best.leg, best.at);
    if (best.gap > MERGE_M) lines.push([p, best.at]);
  }

  const nodes: Record<string, Pt> = {};
  const list: [string, Pt][] = [];
  const nodeAt = (p: Pt): string => {
    const known = list.find(([, q]) => dist(p, q) <= MERGE_M);
    if (known) return known[0];
    const id = `n${list.length}`;
    list.push([id, p]);
    nodes[id] = p;
    return id;
  };
  // Ends first, so that a portal's own position wins the merge.
  ends.forEach(nodeAt);
  const links: [string, string][] = [];
  for (const line of lines) for (let i = 1; i < line.length; i++) links.push([nodeAt(line[i - 1]), nodeAt(line[i])]);
  return buildGraph(nodes, links);
}

/** Where two segments cross, strictly inside both; null when they do not. */
function crossing(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const k = rx * sy - ry * sx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [a[0] + rx * t, a[1] + ry * t] : null;
}

const graphs: Record<string, WalkGraph> = { [NIBIRU_ID]: siteGraph() };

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
