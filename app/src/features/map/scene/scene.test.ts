import { describe, expect, it } from 'vitest';
// maplibre's own validator (a dependency of maplibre-gl) catches bad expressions before a device does.
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { Polygon } from 'geojson';
import { NIBIRU_CENTER } from '@/data';
import { liftPx, pixelsPerMetre } from '../lift';
import { buildNibiruScene } from './nibiru';
import { STREET_SOURCE, hackstageStyle, nibiruStyle } from './style';

describe('Nibiru scene', () => {
  const scene = buildNibiruScene();

  it('has ground, paths, buildings and light', () => {
    expect(scene.fills.features.length).toBeGreaterThan(15);
    expect(scene.lines.features.length).toBeGreaterThan(30);
    expect(scene.solids.features.length).toBeGreaterThan(200);
    expect(scene.glows.features.length).toBeGreaterThan(5);
  });

  it('only makes valid extrusions with closed rings', () => {
    for (const f of scene.solids.features) {
      const p = f.properties as { base: number; height: number; color: string };
      expect(p.height).toBeGreaterThan(p.base);
      expect(p.base).toBeGreaterThanOrEqual(0);
      expect(p.color).toMatch(/^#[0-9a-f]{6}$/i);
      const ring = (f.geometry as Polygon).coordinates[0];
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring[0]).toEqual(ring[ring.length - 1]);
    }
  });

  it('is built once', () => {
    expect(buildNibiruScene()).toBe(scene);
  });
});

describe('styles', () => {
  it('Nibiru needs no network at all', () => {
    const style = nibiruStyle(NIBIRU_CENTER);
    const json = JSON.stringify(style);
    expect(json).not.toMatch(/https?:\/\//);
    expect(style.glyphs).toBeUndefined();
    expect(style.sprite).toBeUndefined();
    for (const source of Object.values(style.sources)) expect(source.type).toBe('geojson');
    const ids = style.layers.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of style.layers) if ('source' in l && l.source) expect(style.sources[l.source]).toBeDefined();
  });

  it('Hackstage asks for tiles only with an anchor and while streets are allowed', () => {
    expect(hackstageStyle(null, true).sources[STREET_SOURCE]).toBeUndefined();
    expect(hackstageStyle([26.1, 44.4], false).sources[STREET_SOURCE]).toBeUndefined();
    const street = hackstageStyle([26.1, 44.4], true);
    expect(street.sources[STREET_SOURCE]).toBeDefined();
    for (const l of street.layers) if ('source' in l && l.source) expect(street.sources[l.source]).toBeDefined();
  });
});

describe('style validation', () => {
  it('passes the maplibre style spec', () => {
    const styles = [nibiruStyle(NIBIRU_CENTER), hackstageStyle(null, true), hackstageStyle([26.1, 44.4], true), hackstageStyle([26.1, 44.4], false)];
    for (const style of styles) expect(validateStyleMin(style).map((e) => e.message)).toEqual([]);
  });
});

describe('marker lift', () => {
  it('doubles pixels per metre with each zoom level', () => {
    expect(pixelsPerMetre(17, 44)).toBeCloseTo(pixelsPerMetre(16, 44) * 2, 6);
  });

  it('is zero looking straight down and grows with pitch', () => {
    expect(liftPx(20, 17, 0, 44)).toBeCloseTo(0, 6);
    expect(liftPx(20, 17, 60, 44)).toBeGreaterThan(liftPx(20, 17, 30, 44));
  });
});
