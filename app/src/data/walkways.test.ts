import { describe, expect, it } from 'vitest';
import { haversine } from '@/lib/geo';
import { gatesOf } from './gates';
import { stageFront, stagesOf } from './stages';
import { HACKSTAGE_ID, NIBIRU_ID } from './venues';
import {
  astar,
  buildGraph,
  pathLength,
  polylineLength,
  routeBetween,
  routeOnGraph,
  walkGraphOf,
  walkways,
  walkwaysOf,
} from './walkways';
import type { Pt } from './walkways';

// A 100 m square with one expensive detour:
//
//   d ─── c ───── e
//   │     │       │
//   a ─── b       f      (no edge b–f)
const square = buildGraph(
  { a: [0, 0], b: [100, 0], c: [100, 100], d: [0, 100], e: [300, 100], f: [300, 0], lonely: [900, 900] },
  [
    ['a', 'b'],
    ['b', 'c'],
    ['c', 'd'],
    ['d', 'a'],
    ['c', 'e'],
    ['e', 'f'],
  ],
);
const at = (id: string): number => square.ids.indexOf(id);
const names = (path: number[] | null): string[] | null => path?.map((i) => square.ids[i]) ?? null;

describe('astar', () => {
  it('finds the shortest path, not the one with fewest hops', () => {
    expect(names(astar(square.points, square.adjacency, at('a'), at('c')))).toEqual(['a', 'b', 'c']);
    expect(names(astar(square.points, square.adjacency, at('a'), at('f')))).toEqual(['a', 'b', 'c', 'e', 'f']);
    expect(names(astar(square.points, square.adjacency, at('d'), at('e')))).toEqual(['d', 'c', 'e']);
  });

  it('handles the trivial and the impossible case', () => {
    expect(names(astar(square.points, square.adjacency, at('b'), at('b')))).toEqual(['b']);
    expect(astar(square.points, square.adjacency, at('a'), at('lonely'))).toBeNull();
  });

  it('is optimal against brute force on the Nibiru graph', () => {
    const graph = walkGraphOf(NIBIRU_ID);
    const n = graph.points.length;
    // Floyd–Warshall as the reference.
    const d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
    for (const [a, b] of graph.edges) {
      const len = Math.hypot(graph.points[a][0] - graph.points[b][0], graph.points[a][1] - graph.points[b][1]);
      d[a][b] = len;
      d[b][a] = len;
    }
    for (let k = 0; k < n; k++)
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const path = astar(graph.points, graph.adjacency, i, j);
        // Every node is reachable from every other: nobody gets stranded.
        expect(path).not.toBeNull();
        expect(polylineLength((path ?? []).map((k) => graph.points[k]))).toBeCloseTo(d[i][j], 6);
      }
    }
  });
});

describe('routeOnGraph', () => {
  it('snaps both ends onto the nearest edge and walks the graph between them', () => {
    const from: Pt = [50, -10];
    const to: Pt = [200, 110];
    const path = routeOnGraph(square, from, to);
    expect(path).toEqual([from, [50, 0], [100, 0], [100, 100], [200, 100], to]);
    expect(polylineLength(path)).toBeCloseTo(10 + 50 + 100 + 100 + 10, 6);
  });

  it('walks along a single edge without visiting its ends', () => {
    expect(routeOnGraph(square, [20, 5], [80, -5])).toEqual([
      [20, 5],
      [20, 0],
      [80, 0],
      [80, -5],
    ]);
  });

  it('goes straight when the ends are close or the graph cannot help', () => {
    expect(routeOnGraph(square, [10, 10], [20, 20])).toEqual([
      [10, 10],
      [20, 20],
    ]);
    const empty = buildGraph({}, []);
    expect(routeOnGraph(empty, [0, 0], [500, 500])).toEqual([
      [0, 0],
      [500, 500],
    ]);
    // 'lonely' has no edges, so a far-away target still snaps to the connected part.
    const far = routeOnGraph(square, [0, 0], [900, 900]);
    expect(far[0]).toEqual([0, 0]);
    expect(far[far.length - 1]).toEqual([900, 900]);
  });

  it('never returns a route shorter than the straight line', () => {
    const pts: Pt[] = [
      [-30, 40],
      [140, 60],
      [310, -20],
      [60, 130],
    ];
    for (const a of pts) {
      for (const b of pts) {
        const straight = Math.hypot(a[0] - b[0], a[1] - b[1]);
        expect(polylineLength(routeOnGraph(square, a, b))).toBeGreaterThanOrEqual(straight - 1e-9);
      }
    }
  });
});

describe('Nibiru routes', () => {
  const gates = gatesOf(NIBIRU_ID);
  const tokyo = gates.find((g) => g.id === 'gate-tokyo')!;
  const rio = gates.find((g) => g.id === 'gate-rio')!;

  it('draws one segment per graph edge', () => {
    const graph = walkGraphOf(NIBIRU_ID);
    expect(walkwaysOf(NIBIRU_ID)).toHaveLength(graph.edges.length);
    expect(walkwaysOf(HACKSTAGE_ID)).toHaveLength(0);
    for (const w of walkways) expect(w.path).toHaveLength(2);
    expect(new Set(walkways.map((w) => w.id)).size).toBe(walkways.length);
  });

  it('puts every gate and stage front on a path', () => {
    const graph = walkGraphOf(NIBIRU_ID);
    const onNode = (p: [number, number]): boolean =>
      walkwaysOf(NIBIRU_ID).some((w) => w.path.some((q) => haversine(p, q) < 2));
    expect(graph.points.length).toBeGreaterThan(20);
    for (const gate of gates) expect(onNode(gate.position), gate.id).toBe(true);
    for (const stage of stagesOf(NIBIRU_ID)) expect(onNode(stageFront(stage.id)!), stage.id).toBe(true);
  });

  it('routes from the main entrance to the main stage along the paths', () => {
    const target = stageFront('main')!;
    const path = routeBetween(NIBIRU_ID, tokyo.position, target);
    const straight = haversine(tokyo.position, target);
    const length = pathLength(path);

    expect(path[0]).toBe(tokyo.position);
    expect(path[path.length - 1]).toBe(target);
    expect(path.length).toBeGreaterThan(3);
    // Longer than the crow flies, but not a sightseeing tour.
    expect(length).toBeGreaterThan(straight);
    expect(length).toBeLessThan(straight * 1.5);
    // Entering the arena means passing its one entrance.
    const vantor = gates.find((g) => g.id === 'gate-vantor')!;
    expect(path.some((p) => haversine(p, vantor.position) < 1)).toBe(true);
    // The route has the same length walked backwards.
    expect(pathLength(routeBetween(NIBIRU_ID, target, tokyo.position))).toBeCloseTo(length, 3);
  });

  it('measures route length as the sum of its legs', () => {
    const path = routeBetween(NIBIRU_ID, rio.position, stageFront('essence')!);
    let sum = 0;
    for (let i = 1; i < path.length; i++) sum += haversine(path[i - 1], path[i]);
    expect(pathLength(path)).toBeCloseTo(sum, 9);
    expect(pathLength([])).toBe(0);
    expect(pathLength([rio.position])).toBe(0);
    // 100 m due north is 100 m.
    expect(pathLength([[28.64, 43.96], [28.64, 43.96 + 100 / 111_320]])).toBeCloseTo(100, 0);
  });

  it('keeps every pair of gates within a sane detour', () => {
    for (const a of gates) {
      for (const b of gates) {
        if (a === b) continue;
        const straight = haversine(a.position, b.position);
        const length = pathLength(routeBetween(NIBIRU_ID, a.position, b.position));
        expect(length, `${a.id} → ${b.id}`).toBeGreaterThanOrEqual(straight - 0.01);
        expect(length, `${a.id} → ${b.id}`).toBeLessThan(straight * 1.9 + 40);
      }
    }
  });

  it('is a straight line where there is no graph', () => {
    const [a, b] = gatesOf(HACKSTAGE_ID);
    expect(routeBetween(HACKSTAGE_ID, a.position, b.position)).toEqual([a.position, b.position]);
  });
});
