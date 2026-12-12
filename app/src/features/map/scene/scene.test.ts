import { describe, expect, it } from 'vitest';
// maplibre's own validator (a dependency of maplibre-gl) catches bad expressions before a device does.
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { gates, stages } from '@/data';
import { FENCE, PORTALS, STAGES, nearestPath, scenePlan } from './layout';
import { nibiruStyle } from './style';

describe('ground style', () => {
  const style = nibiruStyle();

  it('needs no network at all', () => {
    expect(JSON.stringify(style)).not.toMatch(/https?:\/\//);
    expect(style.glyphs).toBeUndefined();
    expect(style.sprite).toBeUndefined();
  });

  it('passes the maplibre style spec', () => {
    expect(validateStyleMin(style).map((e) => e.message)).toEqual([]);
  });

  it('leaves everything that stands up to the 3D layer', () => {
    expect(style.layers.map((l) => l.type)).not.toContain('fill-extrusion');
  });
});

describe('scene plan', () => {
  const plan = scenePlan();

  it('is the same every time', () => {
    expect(scenePlan()).toEqual(plan);
  });

  it('has a model for every stage and portal in the data', () => {
    expect(STAGES.map((s) => s.id)).toEqual(stages.map((s) => s.id));
    expect(PORTALS.map((p) => p.id)).toEqual(gates.map((g) => g.id));
  });

  it('keeps trees off the paths and stays inside the phone budget', () => {
    for (const t of plan.trees) expect(nearestPath([t.x, t.y]).gap).toBeGreaterThan(0);
    expect(plan.trees.length).toBeLessThan(1800);
    expect(plan.people.length).toBeLessThan(1600);
    expect(FENCE.length).toBeGreaterThan(8);
  });
});
