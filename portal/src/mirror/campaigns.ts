/**
 * What the mirror does to people, one entry per sponsor idea. The brand names are invented, but the first:
 * the mirror opens with Coca-Cola, which the team has the agreement to show in the demo and the pitch.
 */
import { CanvasTexture, SRGBColorSpace } from 'three';
import type { EffectKind } from './effects.ts';
import type { WornKind } from './worn.ts';

export type HeadKind = 'none' | 'planet' | 'disco' | 'helmet' | 'tv';
export type ItemKind = 'none' | 'perfume' | 'can';
export type BackKind = 'none' | 'tokyo' | 'planet' | 'dim';

export interface Campaign {
  id: string;
  title: string;
  /** What is for sale here, for the operator and the jury. */
  sells: string;
  heads: HeadKind;
  wear?: 'shades' | WornKind;
  /** Over the whole picture. */
  effect?: EffectKind;
  item: ItemKind;
  back: BackKind;
  /** Four shirts side by side, or none: clothes stay as they are. */
  shirts: ((g: CanvasRenderingContext2D, column: number) => void) | null;
  /** A new shirt, or pair of glasses, every few seconds. */
  lookbook?: boolean;
  /** How much of the cloth's own folds and shine stay: silk 1.3, cotton 1. */
  cloth: number;
  accent: string;
}

export const SHIRT_W = 512;
export const SHIRT_H = 640;
/** Where the shoulder points and the hips fall on a shirt's drawing. */
const CHEST_Y = 235;
const MID = SHIRT_W / 2;

/** Dots per unit of the drawings: a chest close to the camera fills half the portal. */
const FINE = 1.75;

const FONT = "'Unbounded Variable', sans-serif";

function fill(g: CanvasRenderingContext2D, color: string | CanvasGradient): void {
  g.fillStyle = color;
  g.fillRect(0, 0, SHIRT_W, SHIRT_H);
}

function down(g: CanvasRenderingContext2D, ...colors: string[]): CanvasGradient {
  const k = g.createLinearGradient(0, 0, 0, SHIRT_H);
  colors.forEach((c, i) => k.addColorStop(i / (colors.length - 1), c));
  return k;
}

/** Text as large as it fits across the chest. */
export function chest(g: CanvasRenderingContext2D, text: string, y: number, width: number, color: string, weight = 800, max = 120): number {
  let size = max;
  g.font = `${weight} ${size}px ${FONT}`;
  const w = g.measureText(text).width;
  if (w > width) size *= width / w;
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, MID, y);
  return size;
}

function orbit(g: CanvasRenderingContext2D, y: number, r: number, ball: string, ring: string, line: number): void {
  g.save();
  g.translate(MID, y);
  g.rotate(-0.35);
  g.lineWidth = line;
  g.strokeStyle = ring;
  g.beginPath();
  g.ellipse(0, 0, r * 1.75, r * 0.42, 0, Math.PI, Math.PI * 2);
  g.stroke();
  g.fillStyle = ball;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(0, 0, r * 1.75, r * 0.42, 0, 0, Math.PI);
  g.stroke();
  g.restore();
}

const nibiru = (g: CanvasRenderingContext2D, i: number): void => {
  const [bg, ball, ink] = [
    ['#2a1140', '#ff9ccb', '#fff4e6'],
    ['#f5ead9', '#e2436f', '#1b1030'],
    ['#e2436f', '#ffd0a1', '#fff4e6'],
    ['#12352f', '#ffb45c', '#fff4e6'],
  ][i];
  fill(g, bg);
  orbit(g, CHEST_Y - 30, 62, ball, ink, 11);
  chest(g, 'NIBIRU', CHEST_Y + 105, 270, ink);
};

const nova = (g: CanvasRenderingContext2D, i: number): void => {
  if (i === 0) {
    fill(g, '#1238ff');
    for (let y = -40; y < SHIRT_H; y += 74) {
      g.fillStyle = '#ff5fb0';
      g.beginPath();
      g.moveTo(0, y + 40);
      g.bezierCurveTo(150, y - 30, 360, y + 110, SHIRT_W, y + 20);
      g.lineTo(SHIRT_W, y + 50);
      g.bezierCurveTo(360, y + 140, 150, y, 0, y + 70);
      g.fill();
    }
    chest(g, 'nova', CHEST_Y + 10, 250, '#fffbe8', 900, 110);
  } else if (i === 1) {
    const s = 64;
    for (let y = 0; y < SHIRT_H; y += s)
      for (let x = 0; x < SHIRT_W; x += s) {
        g.fillStyle = (x / s + y / s) % 2 ? '#101010' : '#e9ff3d';
        g.fillRect(x, y, s, s);
      }
    g.fillStyle = '#ff3b21';
    g.beginPath();
    g.arc(MID, CHEST_Y + 10, 105, 0, Math.PI * 2);
    g.fill();
    chest(g, 'nova', CHEST_Y + 10, 165, '#fffbe8', 900, 80);
  } else if (i === 2) {
    fill(g, down(g, '#ffb35c', '#ff4f79', '#7a2cff', '#0e1a5c'));
    g.fillStyle = '#fff3c9';
    for (let k = 0; k < 7; k++) {
      g.save();
      g.beginPath();
      g.arc(MID, CHEST_Y + 40, 118, 0, Math.PI * 2);
      g.clip();
      g.fillRect(0, CHEST_Y - 78 + k * 34, SHIRT_W, 30 - k * 3.6);
      g.restore();
    }
    chest(g, 'NOVA', CHEST_Y + 215, 190, '#fff3c9', 800, 60);
  } else {
    fill(g, '#f4efe6');
    g.strokeStyle = '#0f5c4a';
    g.lineWidth = 7;
    for (let k = 0; k < 15; k++) {
      g.beginPath();
      for (let a = 0; a <= 64; a++) {
        const t = (a / 64) * Math.PI * 2;
        const r = 22 + k * 25 + Math.sin(t * 3 + k * 0.4) * (5 + k * 1.6) + Math.cos(t * 2 - k * 0.3) * 8;
        g.lineTo(MID + 30 + Math.cos(t) * r, CHEST_Y + 60 + Math.sin(t) * r * 1.1);
      }
      g.stroke();
    }
    g.fillStyle = '#f4efe6';
    g.fillRect(MID - 135, CHEST_Y - 40, 270, 88);
    chest(g, 'nova', CHEST_Y, 240, '#0f5c4a', 900, 92);
  }
};

const disco = (g: CanvasRenderingContext2D, i: number): void => {
  const s = 32;
  const tints = [
    ['#ff7ac6', '#ffd6ee', '#b32a7c'],
    ['#7ad7ff', '#e2f7ff', '#1f6fb0'],
    ['#ffd166', '#fff4cf', '#c47a12'],
    ['#b79cff', '#eee6ff', '#5a35c9'],
  ][i];
  let seed = 7 + i * 31;
  for (let y = 0; y < SHIRT_H; y += s)
    for (let x = 0; x < SHIRT_W; x += s) {
      seed = (seed * 16807) % 2147483647;
      g.fillStyle = tints[seed % 11 < 5 ? 0 : seed % 11 < 8 ? 2 : 1];
      g.fillRect(x, y, s, s);
      g.fillStyle = 'rgba(20,8,24,.55)';
      g.fillRect(x, y, s, 3);
      g.fillRect(x, y, 3, s);
    }
};

const happi = (g: CanvasRenderingContext2D, i: number): void => {
  const bg = ['#1c2b5a', '#7d1f2d', '#1d3f3a', '#33264f'][i];
  fill(g, bg);
  g.strokeStyle = 'rgba(245,234,217,.34)';
  g.lineWidth = 4;
  // Overlapping waves, a pattern far older than any brand.
  for (let y = 380, row = 0; y < SHIRT_H + 60; y += 26, row++)
    for (let x = row % 2 ? -52 : 0; x < SHIRT_W + 52; x += 104)
      for (const r of [50, 34, 18]) {
        g.beginPath();
        g.arc(x, y, r, Math.PI, 0);
        g.fillStyle = bg;
        g.fill();
        g.stroke();
      }
  // The collar's two bands.
  g.fillStyle = '#f5ead9';
  for (const k of [-1, 1]) {
    g.beginPath();
    g.moveTo(MID + k * 96, 0);
    g.lineTo(MID + k * 52, 0);
    g.lineTo(MID + k * 4, 330);
    g.lineTo(MID + k * 4, SHIRT_H);
    g.lineTo(MID + k * 46, SHIRT_H);
    g.lineTo(MID + k * 46, 345);
    g.fill();
  }
};

const suit = (g: CanvasRenderingContext2D, i: number): void => {
  fill(g, '#eceae6');
  const c = ['#ff6a3d', '#3d7bff', '#ffb400', '#23b08a'][i];
  g.fillStyle = c;
  g.fillRect(0, 60, SHIRT_W, 26);
  g.fillRect(0, 560, SHIRT_W, 30);
  g.fillStyle = '#c9c5be';
  g.fillRect(MID - 5, 90, 10, 460);
  g.fillStyle = '#3a3836';
  g.beginPath();
  g.roundRect(MID - 105, CHEST_Y + 55, 210, 120, 22);
  g.fill();
  ['#ff6a3d', '#ffd23d', '#5fe08f'].forEach((k, n) => {
    g.fillStyle = k;
    g.beginPath();
    g.arc(MID - 58 + n * 58, CHEST_Y + 115, 17, 0, Math.PI * 2);
    g.fill();
  });
  orbit(g, CHEST_Y - 35, 27, c, '#3a3836', 6);
};

/** The brand the mirror opens with; key B types the juror's own over it, in front of them. */
export const custom = {
  name: 'Coca-Cola',
  color: '#e61d2b',
  logo: null as ImageBitmap | null,
  /** The logo is a one-colour mark: it is drawn in whatever colour reads on the cloth or the can. */
  mono: false,
};

/** The brand's logo, ready to draw on something of the colour `ink` reads on. */
export function mark(ink: string): CanvasImageSource | null {
  const { logo } = custom;
  if (!logo || !custom.mono) return logo;
  const canvas = document.createElement('canvas');
  canvas.width = logo.width;
  canvas.height = logo.height;
  const g = canvas.getContext('2d')!;
  g.drawImage(logo, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = ink;
  g.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Black or white, whichever reads on it. */
export function inkOn(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const lin = [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2);
  return lin[0] * 0.2126 + lin[1] * 0.7152 + lin[2] * 0.0722 > 0.3 ? '#141012' : '#fffaf2';
}

const own = (g: CanvasRenderingContext2D, i: number): void => {
  const flip = i % 2 === 1;
  const ink = inkOn(custom.color);
  fill(g, flip ? ink : custom.color);
  const front = flip ? custom.color : ink;
  if (custom.logo) {
    const k = Math.min(330 / custom.logo.width, 230 / custom.logo.height);
    const [w, h] = [custom.logo.width * k, custom.logo.height * k];
    g.drawImage(mark(front)!, MID - w / 2, CHEST_Y + 20 - h / 2, w, h);
    return;
  }
  const words = custom.name.trim().split(/\s+/).slice(0, 3);
  const step = words.length > 1 ? 84 : 0;
  words.forEach((w, n) => chest(g, w, CHEST_Y + 10 + (n - (words.length - 1) / 2) * step, 290, front, 900, words.length > 1 ? 78 : 112));
};

export const campaigns: Campaign[] = [
  // The brand first: a shirt and a can, the look a sponsor pays for. Then the products, which look filmed, the filters, the party.
  { id: 'brand', title: custom.name, sells: 'Tricou și doză de brand: ridică mâna', heads: 'none', item: 'can', back: 'none', shirts: own, cloth: 1, accent: custom.color },
  { id: 'ochelari', title: 'Lumo, ochelari de soare', sells: 'Ochelari: îi probezi din mers', heads: 'none', wear: 'shades', item: 'none', back: 'none', shirts: null, lookbook: true, cloth: 1, accent: '#ffc27a' },
  { id: 'cola', title: 'Orbita Cola', sells: 'Băuturi: ridică mâna, prinzi doza', heads: 'none', item: 'can', back: 'none', shirts: null, cloth: 1, accent: '#ff6a2b' },
  { id: 'parfum', title: 'Parfum Kepra', sells: 'Parfumuri: ridică mâna, apare sticla', heads: 'none', item: 'perfume', back: 'none', shirts: null, cloth: 1.35, accent: '#e9c48b' },
  { id: 'flori', title: 'Coroană de flori', sells: 'Filtru de festival: flori și sclipici', heads: 'none', wear: 'flori', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#ff9ccb' },
  { id: 'neon', title: 'Contur neon', sells: 'Filtru: conturul tău se aprinde', heads: 'none', effect: 'neon', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#ff4fa3' },
  { id: 'casti', title: 'Căști cu urechi', sells: 'Filtru: căști luminoase, deschide gura', heads: 'none', wear: 'casti', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#7ad7ff' },
  { id: 'ecou', title: 'Ecou', sells: 'Filtru: mișcă-te și lași urme', heads: 'none', effect: 'ecou', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#ffb45c' },
  { id: 'fluturi', title: 'Fluturi', sells: 'Filtru: ridică mâna, se așază pe ea', heads: 'none', wear: 'fluturi', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#ffcf6b' },
  { id: 'desen', title: 'Bandă desenată', sells: 'Filtru: ești într-o revistă', heads: 'none', effect: 'desen', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#ffd23d' },
  { id: 'coroana', title: 'Regatul tău', sells: 'Filtru: coroană și sclipici', heads: 'none', wear: 'coroana', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#ffd166' },
  { id: 'stele', title: 'Praf de stele', sells: 'Filtru: ridică mâna, curg stele', heads: 'none', effect: 'stele', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#b79cff' },
  { id: 'caseta', title: 'Casetă video', sells: 'Filtru: petrecerea, ca pe casetă', heads: 'none', effect: 'caseta', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#8fd6ff' },
  { id: 'planete', title: 'Capete de planete', sells: 'Portalul festivalului', heads: 'planet', item: 'none', back: 'none', shirts: nibiru, cloth: 1, accent: '#ff9ccb' },
  { id: 'haine', title: 'Nova, colecția de vară', sells: 'Haine: le probezi fără cabină', heads: 'none', item: 'none', back: 'none', shirts: nova, lookbook: true, cloth: 1, accent: '#ff5fb0' },
  { id: 'disco', title: 'Discoteca', sells: 'Aftermovie și petreceri', heads: 'disco', item: 'none', back: 'dim', shirts: disco, cloth: 1.2, accent: '#b79cff' },
  { id: 'kepra', title: 'Vacanță pe Kepra', sells: 'Turism și telecom', heads: 'helmet', item: 'none', back: 'planet', shirts: suit, cloth: 1, accent: '#ff8a4d' },
  { id: 'tokyo', title: 'Ești în Tokyo', sells: 'Linii aeriene', heads: 'none', item: 'none', back: 'tokyo', shirts: happi, cloth: 1, accent: '#ffb45c' },
  { id: 'tv', title: 'Ești la televizor', sells: 'Televiziuni și streaming', heads: 'tv', item: 'none', back: 'none', shirts: null, cloth: 1, accent: '#8fd6ff' },
];

const sheets = new Map<string, CanvasTexture>();

/** Four shirts in one picture, drawn once; the own brand is drawn again when it changes. */
export function shirtSheet(c: Campaign, again = false): CanvasTexture | null {
  if (!c.shirts) return null;
  let t = sheets.get(c.id);
  if (t && !again) return t;
  const canvas = (t?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
  canvas.width = SHIRT_W * 4 * FINE;
  canvas.height = SHIRT_H * FINE;
  const g = canvas.getContext('2d')!;
  for (let i = 0; i < 4; i++) {
    g.save();
    g.scale(FINE, FINE);
    g.translate(i * SHIRT_W, 0);
    g.beginPath();
    g.rect(0, 0, SHIRT_W, SHIRT_H);
    g.clip();
    c.shirts(g, i);
    g.restore();
  }
  if (!t) {
    t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    sheets.set(c.id, t);
  }
  t.needsUpdate = true;
  return t;
}
