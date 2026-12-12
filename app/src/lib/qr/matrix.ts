/**
 * Pure geometry for drawing a QR matrix as one SVG path, in module units
 * (one module = 1 × 1). No DOM, no dependency on the encoder.
 */

export type DarkAt = (x: number, y: number) => boolean;

export interface LogoWindow {
  /** First module of the cleared square (inclusive). */
  from: number;
  /** One past the last module (exclusive). */
  to: number;
}

const EYE = 7;

/** True inside one of the three 7 × 7 finder patterns. */
export function isFinder(x: number, y: number, size: number): boolean {
  const near = (v: number): boolean => v < EYE;
  const far = (v: number): boolean => v >= size - EYE;
  return (near(x) && near(y)) || (far(x) && near(y)) || (near(x) && far(y));
}

/**
 * Centre square to leave empty for a logo. `fraction` is the share of the QR's
 * width; the result is an odd number of modules so it sits exactly on the centre,
 * and is capped at 30 % of the width — with error-correction level H that hides
 * under 10 % of the modules, well inside what the code can recover.
 * Null when the symbol is too small to give anything away.
 */
export function logoWindow(size: number, fraction: number): LogoWindow | null {
  if (size < 25 || fraction <= 0) return null;
  const capped = Math.min(fraction, 0.3);
  let side = Math.round(size * capped);
  if (side % 2 === 0) side -= 1;
  if (side < 5) return null;
  const from = (size - side) / 2;
  return { from, to: from + side };
}

export function inWindow(x: number, y: number, w: LogoWindow | null): boolean {
  return w !== null && x >= w.from && x < w.to && y >= w.from && y < w.to;
}

function n(v: number): string {
  return String(Math.round(v * 100) / 100);
}

/** A rounded rectangle as a closed subpath, drawn clockwise. */
export function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  if (k === 0) return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
  return (
    `M${n(x + k)} ${n(y)}h${n(w - 2 * k)}a${n(k)} ${n(k)} 0 0 1 ${n(k)} ${n(k)}` +
    `v${n(h - 2 * k)}a${n(k)} ${n(k)} 0 0 1 ${n(-k)} ${n(k)}` +
    `h${n(-(w - 2 * k))}a${n(k)} ${n(k)} 0 0 1 ${n(-k)} ${n(-k)}` +
    `v${n(-(h - 2 * k))}a${n(k)} ${n(k)} 0 0 1 ${n(k)} ${n(-k)}Z`
  );
}

/**
 * One finder pattern as ring + dot. Meant for `fill-rule: evenodd`, which turns
 * the second rectangle into the ring's hole.
 */
export function eyePath(x: number, y: number, roundness: number): string {
  const k = Math.max(0, Math.min(1, roundness));
  return roundRect(x, y, 7, 7, 2.2 * k) + roundRect(x + 1, y + 1, 5, 5, 1.4 * k) + roundRect(x + 2, y + 2, 3, 3, 1 * k);
}

export interface PathOptions {
  /** Corner radius of a lone module, 0 (square) to 0.5 (dot). */
  radius?: number;
  /** Modules to leave out (logo window). */
  skip?: DarkAt;
  /** Draw the three finder patterns as smooth eyes instead of module by module. */
  eyes?: boolean;
}

/**
 * The whole symbol as one path. A module's corner is rounded only when both
 * neighbours on that corner are light, so runs of modules read as continuous
 * bars with soft ends — friendlier than squares, and just as scannable.
 */
export function qrPath(size: number, dark: DarkAt, options: PathOptions = {}): string {
  const r = Math.max(0, Math.min(0.5, options.radius ?? 0.42));
  const eyes = options.eyes ?? true;
  const skip = options.skip;
  const on = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < size && y < size && dark(x, y) && !(skip && skip(x, y)) && !(eyes && isFinder(x, y, size));

  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!on(x, y)) continue;
      const top = on(x, y - 1);
      const right = on(x + 1, y);
      const bottom = on(x, y + 1);
      const left = on(x - 1, y);
      const tl = !top && !left ? r : 0;
      const tr = !top && !right ? r : 0;
      const br = !bottom && !right ? r : 0;
      const bl = !bottom && !left ? r : 0;
      d += `M${n(x + tl)} ${y}H${n(x + 1 - tr)}`;
      if (tr) d += `A${n(tr)} ${n(tr)} 0 0 1 ${x + 1} ${n(y + tr)}`;
      d += `V${n(y + 1 - br)}`;
      if (br) d += `A${n(br)} ${n(br)} 0 0 1 ${n(x + 1 - br)} ${y + 1}`;
      d += `H${n(x + bl)}`;
      if (bl) d += `A${n(bl)} ${n(bl)} 0 0 1 ${x} ${n(y + 1 - bl)}`;
      d += `V${n(y + tl)}`;
      if (tl) d += `A${n(tl)} ${n(tl)} 0 0 1 ${n(x + tl)} ${y}`;
      d += 'Z';
    }
  }

  if (eyes) {
    const k = r / 0.5;
    d += eyePath(0, 0, k) + eyePath(size - EYE, 0, k) + eyePath(0, size - EYE, k);
  }
  return d;
}

/** Number of modules `qrPath` would draw individually (used by tests and for sanity checks). */
export function countModules(size: number, dark: DarkAt, skip?: DarkAt): number {
  let count = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (dark(x, y) && !(skip && skip(x, y))) count += 1;
    }
  }
  return count;
}
