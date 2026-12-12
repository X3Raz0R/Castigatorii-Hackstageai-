import { describe, expect, it } from 'vitest';
import {
  PATTERN_HUE_SHIFTS,
  SKYLINE_MAX_H,
  SKYLINE_SPAN,
  generateFestival,
  generateLightPattern,
  generateSkyline,
  hueOf,
  mulberry32,
  seedFrom,
} from './skyline';

const CITIES = ['Tokyo', 'Rio', 'Berlin', 'Lisbon', 'Cluj-Napoca', 'São Paulo', ''];

describe('seedFrom', () => {
  it('is a stable 32-bit hash', () => {
    // FNV-1a reference values: must never change, or every city changes its skyline.
    expect(seedFrom('')).toBe(0x811c9dc5);
    expect(seedFrom('a')).toBe(0xe40c292c);
    expect(seedFrom('foobar')).toBe(0xbf9cf968);
  });

  it('separates similar names', () => {
    expect(seedFrom('Tokyo')).not.toBe(seedFrom('Tokyp'));
    expect(seedFrom('ab')).not.toBe(seedFrom('ba'));
  });
});

describe('mulberry32', () => {
  it('replays the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 50 }, () => a());
    const seqB = Array.from({ length: 50 }, () => b());
    expect(seqA).toEqual(seqB);
    expect(seqA.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(seqA).size).toBeGreaterThan(45);
  });

  it('differs between seeds', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe('hueOf', () => {
  it('reads the hue of hex colours', () => {
    expect(hueOf('#ff0000')).toBe(0);
    expect(hueOf('#00ff00')).toBe(120);
    expect(hueOf('#00f')).toBe(240);
    expect(hueOf('#FF5A2A')).toBe(14);
    expect(hueOf('#BF5AF2')).toBe(280);
  });

  it('falls back for greys and junk', () => {
    expect(hueOf('#808080', 200)).toBe(200);
    expect(hueOf('tomato', 7)).toBe(7);
    expect(hueOf('', 7)).toBe(7);
  });
});

describe('generateSkyline', () => {
  it('is deterministic', () => {
    for (const city of CITIES) {
      expect(generateSkyline(city)).toEqual(generateSkyline(city));
    }
  });

  it('ignores case and surrounding spaces', () => {
    expect(generateSkyline('  TOKYO ')).toEqual(generateSkyline('Tokyo'));
  });

  it('gives every city its own skyline', () => {
    const outlines = CITIES.map((city) =>
      JSON.stringify(generateSkyline(city).layers.map((l) => l.buildings.map((b) => [b.w, b.h, b.roof]))),
    );
    expect(new Set(outlines).size).toBe(CITIES.length);
  });

  it('builds three parallax layers, far to near', () => {
    const { layers } = generateSkyline('Tokyo');
    expect(layers).toHaveLength(3);
    for (let i = 1; i < layers.length; i++) {
      expect(layers[i].depth).toBeGreaterThan(layers[i - 1].depth);
      expect(layers[i].speed).toBeGreaterThan(layers[i - 1].speed);
    }
  });

  it('tiles each layer exactly and keeps buildings in bounds', () => {
    for (const city of CITIES) {
      for (const layer of generateSkyline(city).layers) {
        expect(layer.span).toBe(SKYLINE_SPAN);
        expect(layer.buildings.length).toBeGreaterThan(8);
        let cursor = 0;
        for (const b of layer.buildings) {
          // contiguous: no gaps a far layer could peek through at the seam
          expect(b.x).toBeCloseTo(cursor, 3);
          expect(b.w).toBeGreaterThan(0);
          expect(b.h).toBeGreaterThan(0);
          expect(b.h + b.cap).toBeLessThanOrEqual(SKYLINE_MAX_H + 1e-9);
          cursor = b.x + b.w;
        }
        expect(cursor).toBeCloseTo(SKYLINE_SPAN, 3);
      }
    }
  });

  it('lights windows on the two near layers only', () => {
    const [far, mid, near] = generateSkyline('Berlin').layers;
    expect(far.buildings.every((b) => b.lit.length === 0)).toBe(true);
    for (const b of [...mid.buildings, ...near.buildings]) {
      expect(b.lit).toHaveLength(b.cols * b.rows);
      expect(b.lit.every((v) => v >= 0 && v <= 3 && Number.isInteger(v))).toBe(true);
    }
    const all = [...mid.buildings, ...near.buildings].flatMap((b) => b.lit);
    const share = all.filter((v) => v > 0).length / all.length;
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.6);
  });

  it('has one landmark with a beacon in the middle layer', () => {
    for (const city of CITIES) {
      const mid = generateSkyline(city).layers[1].buildings;
      const tallest = mid.reduce((a, b) => (b.h + b.cap > a.h + a.cap ? b : a));
      expect(tallest.beacon).toBe(true);
      expect(['spire', 'antenna']).toContain(tallest.roof);
    }
  });

  it('keeps the moon and stars in the sky', () => {
    const { moon, stars } = generateSkyline('Rio');
    expect(moon.y).toBeLessThan(0.35);
    expect(stars.length).toBeGreaterThan(20);
    expect(stars.every((s) => s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 0.55)).toBe(true);
  });
});

describe('generateFestival', () => {
  it('is deterministic and differs per gate', () => {
    expect(generateFestival('nibiru:gate-tokyo')).toEqual(generateFestival('nibiru:gate-tokyo'));
    expect(generateFestival('nibiru:gate-tokyo')).not.toEqual(generateFestival('nibiru:gate-rio'));
  });

  it('covers the whole width with tents and a crowd', () => {
    const scene = generateFestival('nibiru:gate-berlin');
    const last = scene.tents[scene.tents.length - 1];
    expect(scene.tents[0].x).toBeLessThan(0.05);
    expect(last.x + last.w).toBeGreaterThan(0.9);
    expect(scene.crowd).toHaveLength(40);
    expect(scene.beams.length).toBeGreaterThanOrEqual(4);
    expect(scene.horizon).toBeGreaterThan(0.5);
    expect(scene.horizon).toBeLessThan(0.75);
  });
});

describe('generateLightPattern', () => {
  it('is deterministic and differs per sponsor', () => {
    expect(generateLightPattern('Lumo')).toEqual(generateLightPattern('Lumo'));
    expect(generateLightPattern('Lumo')).not.toEqual(generateLightPattern('Vantor'));
  });

  it('keeps arc segments from overlapping their own copies', () => {
    for (const name of ['Lumo', 'Vantor', 'The Portal']) {
      const p = generateLightPattern(name);
      expect(p.symmetry).toBeGreaterThanOrEqual(3);
      expect(p.symmetry).toBeLessThanOrEqual(7);
      for (const arc of p.arcs) {
        expect(arc.sweep).toBeLessThan((Math.PI * 2) / p.symmetry);
        expect(arc.radius).toBeGreaterThan(0.1);
        expect(arc.radius).toBeLessThan(1);
        expect(PATTERN_HUE_SHIFTS).toContain(arc.hueShift);
      }
    }
  });
});
