import { describe, expect, it } from 'vitest';
import { NIBIRU_CENTER, entrancesOf, gateById, stageFront } from '@/data';
import { haversine, metresToLngLat } from '@/lib/geo';
import { ARRIVAL_M, pathBounds, planRoute } from './route';

const entrances = entrancesOf('nibiru');
const mainFront = stageFront('main');

describe('planRoute', () => {
  it('walks from the user along the paths when on site', () => {
    const me = metresToLngLat(NIBIRU_CENTER, 20, 10); // central plaza
    const plan = planRoute({ venueId: 'nibiru', venueCenter: NIBIRU_CENTER, me, target: mainFront!, entrances });
    expect(plan.fromGate).toBeNull();
    expect(plan.awayM).toBeNull();
    expect(plan.path[0]).toEqual(me);
    expect(plan.path[plan.path.length - 1]).toEqual(mainFront);
    expect(plan.path.length).toBeGreaterThan(2);
    // Never shorter than the crow flies, never an absurd detour.
    const straight = haversine(me, mainFront!);
    expect(plan.distance).toBeGreaterThanOrEqual(straight - 0.01);
    expect(plan.distance).toBeLessThan(straight * 1.8);
    expect(plan.minutes).toBeGreaterThanOrEqual(1);
    expect(plan.arrived).toBe(false);
  });

  it('starts at the nearest entrance when the user is far away', () => {
    const bucharest: [number, number] = [26.1025, 44.4268];
    const plan = planRoute({ venueId: 'nibiru', venueCenter: NIBIRU_CENTER, me: bucharest, target: mainFront!, entrances });
    expect(plan.fromGate).not.toBeNull();
    expect(plan.awayM).toBeGreaterThan(150_000);
    const gate = entrances.find((g) => g.name === plan.fromGate)!;
    expect(plan.path[0]).toEqual(gate.position);
    expect(plan.arrived).toBe(false);
  });

  it('starts at the entrance nearest the target without a GPS fix', () => {
    const rio = gateById('gate-rio', 'nibiru')!;
    const target = metresToLngLat(NIBIRU_CENTER, 90, -150);
    const plan = planRoute({ venueId: 'nibiru', venueCenter: NIBIRU_CENTER, me: null, target, entrances });
    expect(plan.fromGate).toBe(rio.name);
    expect(plan.awayM).toBeNull();
  });

  it('reports arrival within the arrival radius', () => {
    const target = metresToLngLat(NIBIRU_CENTER, 26, 16);
    const near = metresToLngLat(NIBIRU_CENTER, 26 + ARRIVAL_M - 3, 16);
    const plan = planRoute({ venueId: 'nibiru', venueCenter: NIBIRU_CENTER, me: near, target, entrances });
    expect(plan.arrived).toBe(true);
    const far = metresToLngLat(NIBIRU_CENTER, 26 + ARRIVAL_M + 10, 16);
    expect(planRoute({ venueId: 'nibiru', venueCenter: NIBIRU_CENTER, me: far, target, entrances }).arrived).toBe(false);
  });

  it('draws a straight line in a venue without walkways', () => {
    const center: [number, number] = [26.1, 44.4];
    const me = metresToLngLat(center, 0, 0);
    const target = metresToLngLat(center, 30, 40);
    const plan = planRoute({ venueId: 'hackstage', venueCenter: center, me, target, entrances: [] });
    expect(plan.path).toEqual([me, target]);
    expect(plan.distance).toBeCloseTo(50, 0);
  });
});

describe('pathBounds', () => {
  it('boxes a polyline', () => {
    expect(
      pathBounds([
        [1, 5],
        [3, 2],
        [2, 9],
      ]),
    ).toEqual([
      [1, 2],
      [3, 9],
    ]);
    expect(pathBounds([])).toBeNull();
  });
});
