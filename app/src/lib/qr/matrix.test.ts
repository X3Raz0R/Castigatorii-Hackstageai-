import { describe, expect, it } from 'vitest';
import { countModules, eyePath, inWindow, isFinder, logoWindow, qrPath, roundRect } from './matrix';

describe('isFinder', () => {
  it('covers the three corners and nothing else', () => {
    const size = 29;
    expect(isFinder(0, 0, size)).toBe(true);
    expect(isFinder(6, 6, size)).toBe(true);
    expect(isFinder(7, 6, size)).toBe(false);
    expect(isFinder(28, 0, size)).toBe(true);
    expect(isFinder(22, 6, size)).toBe(true);
    expect(isFinder(21, 6, size)).toBe(false);
    expect(isFinder(0, 28, size)).toBe(true);
    expect(isFinder(28, 28, size)).toBe(false); // bottom-right has no finder
    expect(isFinder(14, 14, size)).toBe(false);
  });
});

describe('logoWindow', () => {
  it('is centred and odd-sized', () => {
    const w = logoWindow(33, 0.24)!;
    const side = w.to - w.from;
    expect(side % 2).toBe(1);
    expect(w.from).toBe((33 - side) / 2);
    expect(Number.isInteger(w.from)).toBe(true);
  });

  it('never hides more than 30 % of the width', () => {
    for (const size of [25, 29, 33, 37, 41, 57]) {
      const w = logoWindow(size, 0.9)!;
      expect(w.to - w.from).toBeLessThanOrEqual(Math.ceil(size * 0.3));
      // stays clear of the finder patterns
      expect(w.from).toBeGreaterThanOrEqual(8);
      expect(w.to).toBeLessThanOrEqual(size - 8);
    }
  });

  it('gives nothing away on small symbols or for a zero fraction', () => {
    expect(logoWindow(21, 0.25)).toBeNull();
    expect(logoWindow(33, 0)).toBeNull();
    expect(logoWindow(25, 0.1)).toBeNull(); // would be under 5 modules
  });

  it('inWindow matches the bounds', () => {
    const w = { from: 12, to: 17 };
    expect(inWindow(12, 12, w)).toBe(true);
    expect(inWindow(16, 16, w)).toBe(true);
    expect(inWindow(17, 14, w)).toBe(false);
    expect(inWindow(11, 14, w)).toBe(false);
    expect(inWindow(14, 14, null)).toBe(false);
  });
});

describe('roundRect', () => {
  it('falls back to a plain rectangle without a radius', () => {
    expect(roundRect(1, 2, 3, 4, 0)).toBe('M1 2h3v4h-3Z');
  });

  it('clamps the radius to half the short side', () => {
    expect(roundRect(0, 0, 2, 2, 9)).toBe(roundRect(0, 0, 2, 2, 1));
  });
});

describe('qrPath', () => {
  const none = () => false;

  it('draws nothing for an empty matrix without eyes', () => {
    expect(qrPath(21, none, { eyes: false })).toBe('');
  });

  it('rounds all four corners of a lone module', () => {
    const d = qrPath(21, (x, y) => x === 10 && y === 10, { eyes: false, radius: 0.5 });
    expect(d.match(/A/g)).toHaveLength(4);
    expect(d.startsWith('M10.5 10')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
  });

  it('keeps the shared edge of two neighbours square', () => {
    const d = qrPath(21, (x, y) => y === 10 && (x === 10 || x === 11), { eyes: false, radius: 0.5 });
    // two modules, each rounded only on its outer side
    expect(d.match(/Z/g)).toHaveLength(2);
    expect(d.match(/A/g)).toHaveLength(4);
  });

  it('draws square modules with radius 0', () => {
    const d = qrPath(21, (x, y) => x === 3 && y === 9, { eyes: false, radius: 0 });
    expect(d).toBe('M3 9H4V10H3V9Z');
  });

  it('leaves out skipped modules and treats them as light neighbours', () => {
    const all = () => true;
    const skip = (x: number, y: number) => x === 10 && y === 10;
    const d = qrPath(21, all, { eyes: false, radius: 0.4, skip });
    expect(d.match(/Z/g)).toHaveLength(21 * 21 - 1);
    expect(countModules(21, all, skip)).toBe(21 * 21 - 1);
  });

  it('replaces finder modules with three eyes', () => {
    const d = qrPath(21, (x, y) => isFinder(x, y, 21), { radius: 0.4 });
    // nothing drawn module by module: only 3 eyes × 3 rounded rectangles
    expect(d.match(/Z/g)).toHaveLength(9);
    expect(d).toContain(eyePath(14, 0, 0.8));
  });

  it('never emits NaN or exponent notation', () => {
    const d = qrPath(25, (x, y) => (x * 7 + y * 13) % 3 === 0, { radius: 0.37 });
    expect(d).not.toMatch(/NaN|e-|undefined/);
  });
});
