/** Whose portal this is: a name, a colour, a logo, and a ground on which that logo can be read. */

export interface Brand {
  name: string;
  color: string;
  /** Any shape, best with a transparent background. Left out: the name is written instead. */
  logo?: HTMLCanvasElement;
}

export const NIBI: Brand = { name: 'Nibi', color: '#e4471c' };

const KEY = 'nibi.logo.brand';
const MAX = 900;
const FONT = "'Unbounded Variable', sans-serif";

function sheet(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c.getContext('2d', { willReadFrequently: true })!;
}

/** A file from the operator (PNG, SVG, JPEG), without its empty margins. */
export async function readLogo(src: Blob | string): Promise<HTMLCanvasElement> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    // Not createImageBitmap: it does not take SVG files.
    const img = new Image();
    img.src = url;
    await img.decode();
    const [w, h] = [img.naturalWidth || 600, img.naturalHeight || 600];
    const k = MAX / Math.max(w, h);
    const g = sheet(w * k, h * k);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, g.canvas.width, g.canvas.height);
    const { width, height } = g.canvas;
    const px = g.getImageData(0, 0, width, height).data;
    let [x0, y0, x1, y1] = [width, height, -1, -1];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (px[(y * width + x) * 4 + 3] > 12) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
    if (x1 < 0) throw new Error('empty picture');
    const out = sheet(x1 - x0 + 1, y1 - y0 + 1);
    // No transparency at all: at least not with hard corners.
    const solid = [0, width - 1, (height - 1) * width, height * width - 1].every((i) => px[i * 4 + 3] > 250);
    if (solid) {
      out.beginPath();
      out.roundRect(0, 0, width, height, Math.min(width, height) * 0.12);
      out.clip();
    }
    out.drawImage(g.canvas, -x0, -y0);
    return out.canvas;
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url);
  }
}

export function keepBrand(b: Brand): void {
  try {
    if (b === NIBI) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ name: b.name, color: b.color, logo: b.logo?.toDataURL('image/png') }));
  } catch (err) {
    console.warn('[logo] the brand could not be kept', err);
  }
}

export async function keptBrand(): Promise<Brand | null> {
  try {
    const was = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { name: string; color: string; logo?: string } | null;
    return was && { name: was.name, color: was.color, logo: was.logo ? await readLogo(was.logo) : undefined };
  } catch {
    return null;
  }
}

type Rgb = [number, number, number];
const parse = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const lum = ([r, g, b]: Rgb): number => 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2;
export const contrast = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const NIGHT: Rgb = [0.02, 0.015, 0.02];
const PAPER: Rgb = [1, 0.99, 0.97];
/** The brand's colour first; deeper or paler only when the logo needs it. */
const SHADES: [Rgb, number][] = [
  [NIGHT, 0],
  [NIGHT, 0.4],
  [NIGHT, 0.68],
  [PAPER, 0.55],
  [PAPER, 0.88],
  [NIGHT, 0.86],
];

/** `lums`: how light the logo's pixels are. `clear`: the share of them that can be told from the ground. */
export function groundFor(color: string, lums: number[]): { color: Rgb; lum: number; clear: number } {
  const base = parse(color);
  let best = { color: base, lum: lum(base), clear: 0 };
  let top = -1;
  SHADES.forEach(([to, k], i) => {
    const c = base.map((v, j) => v + (to[j] - v) * k) as Rgb;
    const l = lum(c);
    const clear = lums.filter((x) => contrast(x, l) >= 2.3).length / Math.max(1, lums.length);
    if (clear - i * 0.04 <= top) return;
    top = clear - i * 0.04;
    best = { color: c, lum: l, clear };
  });
  return best;
}

export interface Artwork {
  /** Logo with a margin all round, and the same blurred. */
  logo: HTMLCanvasElement;
  halo: HTMLCanvasElement;
  /** Size of the sheet when the logo's corners reach exactly 1 from its middle. */
  w: number;
  h: number;
  ground: Rgb;
  dark: boolean;
  /** How much the halo must help it stand out. */
  carry: number;
}

/** The wordmark of app/src/assets/Logo.tsx, in one ink: an ember dot would drown in an ember ground. */
function nibi(): HTMLCanvasElement {
  const g = sheet(152 * 6, 72 * 6);
  g.scale(6, 6);
  g.strokeStyle = g.fillStyle = '#fff4e6';
  g.lineWidth = 11;
  g.lineCap = g.lineJoin = 'round';
  for (const d of ['M8 64V48a16 16 0 0 1 32 0v16', 'M62 36v28', 'M84 8v40', 'M138 36v28', 'M84 48a16 16 0 1 0 32 0a16 16 0 1 0 -32 0']) g.stroke(new Path2D(d));
  for (const x of [62, 138]) {
    g.beginPath();
    g.arc(x, 15, 6.5, 0, 7);
    g.fill();
  }
  g.globalAlpha = 0.5;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(138, 15, 11.5, 0, 7);
  g.stroke();
  return g.canvas;
}

/** Up to three words, one under the other. */
function written(name: string, ink: string): HTMLCanvasElement {
  const words = name.trim().split(/\s+/).slice(0, 3);
  const probe = sheet(1, 1);
  probe.font = `800 200px ${FONT}`;
  const widest = Math.max(...words.map((w) => probe.measureText(w).width));
  const size = Math.min(230, (200 * MAX) / widest);
  const g = sheet((widest * size) / 200 + 8, size * (0.98 * words.length + 0.14));
  g.font = `800 ${size}px ${FONT}`;
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  words.forEach((w, i) => g.fillText(w, g.canvas.width / 2, size * (0.56 + i * 0.98)));
  return g.canvas;
}

export function artwork(b: Brand): Artwork {
  const ink = lum(parse(b.color)) > 0.36 ? '#17110f' : '#fff6ea';
  const art = b.logo ?? (b.name === NIBI.name ? nibi() : written(b.name, ink));
  const small = sheet(72, (72 * art.height) / art.width);
  small.drawImage(art, 0, 0, small.canvas.width, small.canvas.height);
  const px = small.getImageData(0, 0, small.canvas.width, small.canvas.height).data;
  const lums: number[] = [];
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 140) lums.push(lum([px[i] / 255, px[i + 1] / 255, px[i + 2] / 255]));
  // A picture with a background of its own reads anywhere: the brand's colour stays as it is.
  const plate = lums.length > (px.length / 4) * 0.93;
  const ground = plate ? { color: parse(b.color), lum: lum(parse(b.color)), clear: 1 } : groundFor(b.color, lums);
  const pad = Math.round(Math.max(art.width, art.height) * 0.2);
  const logo = sheet(art.width + pad * 2, art.height + pad * 2);
  logo.drawImage(art, pad, pad);
  const halo = sheet(logo.canvas.width / 3, logo.canvas.height / 3);
  halo.filter = `blur(${pad / 10}px)`;
  halo.drawImage(logo.canvas, 0, 0, halo.canvas.width, halo.canvas.height);
  const reach = Math.hypot(art.width, art.height) / 2;
  return {
    logo: logo.canvas,
    halo: halo.canvas,
    w: logo.canvas.width / reach,
    h: logo.canvas.height / reach,
    ground: ground.color,
    dark: ground.lum < 0.36,
    carry: 1 - ground.clear,
  };
}
