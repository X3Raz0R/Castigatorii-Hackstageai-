/**
 * SAMPLE CONTENT. Stand-ins that fill the mosaic until people throw their own
 * photos. Files dropped in public/samples/*.{jpg,webp} are used first; without
 * them these scenes are painted in code. None of this is a guest's photo.
 */
import { RELAY_URL } from './link.ts';
import { photoFromImage } from './photos.ts';
import type { Photo } from './photos.ts';
import { seeded } from './worlds/kit.ts';

type G = CanvasRenderingContext2D;
type Rnd = () => number;
type Scene = (g: G, w: number, h: number, r: Rnd, tone: number) => void;

const SKIES = [
  ['#1d3b4a', '#e0764a', '#ffd08a'],
  ['#12222e', '#8d3f3c', '#f2a65e'],
  ['#274b57', '#c9a27c', '#ffe9c4'],
];
const INK = ['#0d0f12', '#140d0c', '#1a1714'];

function sky(g: G, w: number, h: number, stops: string[], to = 1): void {
  const s = g.createLinearGradient(0, 0, 0, h * to);
  stops.forEach((c, i) => s.addColorStop(i / (stops.length - 1), c));
  g.fillStyle = s;
  g.fillRect(0, 0, w, h);
}

function glow(g: G, x: number, y: number, r: number, color: string, a = 1): void {
  const s = g.createRadialGradient(x, y, 0, x, y, r);
  s.addColorStop(0, color);
  s.addColorStop(1, `${color}00`);
  g.globalAlpha = a;
  g.fillStyle = s;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.globalAlpha = 1;
}

/** A standing figure from behind; `arms` 0..1 raises them. */
function person(g: G, x: number, base: number, s: number, arms: number, r: Rnd): void {
  g.beginPath();
  g.ellipse(x, base - s * 0.9, s * 0.085, s * 0.105, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.roundRect(x - s * 0.13, base - s * 0.77, s * 0.26, s * 0.46, s * 0.09);
  g.fill();
  g.fillRect(x - s * 0.1, base - s * 0.4, s * 0.085, s * 0.42);
  g.fillRect(x + s * 0.02, base - s * 0.4, s * 0.085, s * 0.42);
  g.lineWidth = s * 0.055;
  g.lineCap = 'round';
  g.strokeStyle = g.fillStyle;
  for (const d of [-1, 1]) {
    const up = r() < arms;
    g.beginPath();
    g.moveTo(x + d * s * 0.11, base - s * 0.71);
    if (up) g.quadraticCurveTo(x + d * s * 0.27, base - s * 0.8, x + d * s * (0.12 + r() * 0.14), base - s * (1.1 + r() * 0.12));
    else g.quadraticCurveTo(x + d * s * 0.22, base - s * 0.55, x + d * s * 0.17, base - s * 0.36);
    g.stroke();
  }
}

function crowd(g: G, w: number, h: number, r: Rnd, rows: number, arms: number, ink: string): void {
  for (let row = 0; row < rows; row++) {
    const s = h * (0.2 + row * 0.085);
    g.fillStyle = ink;
    g.globalAlpha = 0.55 + (row / rows) * 0.45;
    for (let x = -s * 0.2 + r() * s * 0.2; x < w + s * 0.2; x += s * (0.24 + r() * 0.12)) person(g, x, h * (0.94 + row * 0.1), s, arms, r);
  }
  g.globalAlpha = 1;
}

function water(g: G, w: number, h: number, top: number, r: Rnd, base: string, light: string, cx: number): void {
  const s = g.createLinearGradient(0, top, 0, h);
  s.addColorStop(0, base);
  s.addColorStop(1, '#0b171d');
  g.fillStyle = s;
  g.fillRect(0, top, w, h - top);
  g.fillStyle = light;
  for (let i = 0; i < 170; i++) {
    const k = r();
    const y = top + k * k * (h - top);
    const spread = 10 + k * w * 0.16;
    g.globalAlpha = (0.12 + r() * 0.5) * (1 - k * 0.5);
    g.fillRect(cx + (r() + r() - 1) * spread - 8, y, 6 + r() * 26 * (0.4 + k), 1 + k * 2.4);
  }
  g.globalAlpha = 1;
}

const beach: Scene = (g, w, h, r, tone) => {
  sky(g, w, h, SKIES[tone], 0.62);
  const sun = w * (0.3 + r() * 0.4);
  glow(g, sun, h * 0.5, w * 0.6, '#ffc57a', 0.75);
  g.fillStyle = '#fff0cf';
  g.beginPath();
  g.arc(sun, h * 0.5, w * 0.075, 0, 7);
  g.fill();
  water(g, w, h, h * 0.56, r, '#3c5a5e', '#ffe0a8', sun);
  g.fillStyle = INK[1];
  g.beginPath();
  g.moveTo(0, h * 0.86);
  g.quadraticCurveTo(w * 0.5, h * 0.8, w, h * 0.89);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.fill();
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) person(g, w * (0.3 + i * 0.13 + r() * 0.03), h * 0.89, h * 0.27, 0.4, r);
  if (tone !== 1) {
    g.save();
    g.translate(w * 0.82, h * 0.86);
    g.rotate(-0.12);
    g.fillRect(-2, -h * 0.3, 4, h * 0.3);
    g.beginPath();
    g.arc(0, -h * 0.28, w * 0.19, Math.PI, 0);
    g.fill();
    g.restore();
  }
};

const stage: Scene = (g, w, h, r, tone) => {
  const hue = ['#ffb35c', '#ff6a4a', '#a9dcd8'][tone];
  g.fillStyle = ['#140d0b', '#170a0a', '#0a1214'][tone];
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const x = w * ((i + 0.5) / 9);
    const lean = (r() - 0.5) * w * 0.9;
    const s = g.createLinearGradient(x, h * 0.2, x + lean, h * 0.85);
    s.addColorStop(0, `${hue}a0`);
    s.addColorStop(1, `${hue}00`);
    g.fillStyle = s;
    g.beginPath();
    g.moveTo(x - 3, h * 0.2);
    g.lineTo(x + 3, h * 0.2);
    g.lineTo(x + lean + w * 0.11, h * 0.9);
    g.lineTo(x + lean - w * 0.11, h * 0.9);
    g.fill();
    glow(g, x, h * 0.2, w * 0.08, hue, 0.9);
  }
  glow(g, w / 2, h * 0.62, w * 0.75, hue, 0.6);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = INK[0];
  g.fillRect(0, h * 0.14, w, h * 0.045);
  g.fillRect(0, h * 0.14, w * 0.035, h * 0.6);
  g.fillRect(w * 0.965, h * 0.14, w * 0.035, h * 0.6);
  crowd(g, w, h, r, 4, 0.6, INK[0]);
};

const wheel: Scene = (g, w, h, r, tone) => {
  sky(g, w, h, SKIES[(tone + 1) % 3]);
  const x = w * (0.42 + r() * 0.2);
  const y = h * 0.46;
  const R = Math.min(w, h) * 0.39;
  glow(g, x, y, R * 1.5, '#ffbf7d', 0.35);
  g.strokeStyle = INK[2];
  g.lineWidth = R * 0.028;
  for (const k of [1, 0.9]) {
    g.beginPath();
    g.arc(x, y, R * k, 0, 7);
    g.stroke();
  }
  g.lineWidth = R * 0.011;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + r() * 0.01;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R);
    g.stroke();
    const cx = x + Math.cos(a) * R;
    const cy = y + Math.sin(a) * R;
    g.fillStyle = INK[2];
    g.beginPath();
    g.roundRect(cx - R * 0.055, cy, R * 0.11, R * 0.12, 4);
    g.fill();
    glow(g, cx, cy, R * 0.09, '#ffe2ab', 0.95);
  }
  g.strokeStyle = INK[2];
  g.lineWidth = R * 0.05;
  g.beginPath();
  g.moveTo(x - R * 0.5, h);
  g.lineTo(x, y);
  g.lineTo(x + R * 0.5, h);
  g.stroke();
  g.fillStyle = INK[2];
  g.fillRect(0, h * 0.93, w, h * 0.07);
  for (let i = 0; i < 5; i++) person(g, w * (0.1 + i * 0.2 + r() * 0.06), h * 0.96, h * 0.12, 0.1, r);
};

const moonlit: Scene = (g, w, h, r, tone) => {
  sky(g, w, h, [['#050b10', '#12303a', '#3d6a6c'], ['#0c0b0c', '#2d2422', '#7a5540'], ['#071316', '#1e4144', '#8fa896']][tone], 0.6);
  for (let i = 0; i < 90; i++) {
    g.globalAlpha = 0.2 + r() * 0.7;
    g.fillStyle = '#fff4e4';
    g.fillRect(r() * w, r() * h * 0.5, 1.6, 1.6);
  }
  g.globalAlpha = 1;
  const x = w * (0.3 + r() * 0.4);
  glow(g, x, h * 0.26, w * 0.45, '#ffe9cf', 0.4);
  g.fillStyle = '#fff1dc';
  g.beginPath();
  g.arc(x, h * 0.26, w * 0.085, 0, 7);
  g.fill();
  water(g, w, h, h * 0.57, r, '#16343b', '#fff0d8', x);
};

const planets: Scene = (g, w, h, r, tone) => {
  sky(g, w, h, [['#0a1216', '#264148', '#d99a6c'], ['#110b0a', '#5a2a1f', '#f0a868'], ['#0e1113', '#39474a', '#d9c3a0']][tone]);
  const ball = (x: number, y: number, R: number, a: string, b: string, ringed: boolean): void => {
    const ring = (from: number, to: number): void => {
      if (!ringed) return;
      g.strokeStyle = '#f3d3a6';
      g.lineWidth = R * 0.13;
      g.beginPath();
      g.ellipse(x, y, R * 1.62, R * 0.42, -0.3, from, to);
      g.stroke();
    };
    ring(Math.PI, Math.PI * 2);
    const s = g.createRadialGradient(x - R * 0.45, y - R * 0.45, R * 0.1, x, y, R);
    s.addColorStop(0, a);
    s.addColorStop(0.75, b);
    s.addColorStop(1, '#1a0f0c');
    g.fillStyle = s;
    g.beginPath();
    g.arc(x, y, R, 0, 7);
    g.fill();
    g.save();
    g.clip();
    g.globalAlpha = 0.16;
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i % 2 ? '#fff0d6' : '#3a160c';
      g.fillRect(x - R, y - R + (i / 9) * R * 2, R * 2, R * (0.08 + r() * 0.1));
    }
    g.restore();
    ring(0, Math.PI);
  };
  const m = Math.min(w, h);
  ball(w * (0.36 + r() * 0.1), h * 0.46, m * 0.27, '#ffd09a', '#b5532c', tone !== 2);
  ball(w * 0.8, h * 0.3, m * 0.11, '#e9f0e6', '#5d8480', tone === 2);
  g.fillStyle = INK[1];
  g.fillRect(0, h * 0.87, w, h * 0.13);
  for (let i = 0; i < 6; i++) person(g, w * (0.1 + i * 0.16 + r() * 0.05), h * 0.9, h * 0.17, 0.25, r);
};

const strings: Scene = (g, w, h, r, tone) => {
  sky(g, w, h, [['#0c1418', '#1f3034', '#5a4a3a'], ['#120d0c', '#33211b', '#8a4f30'], ['#0f1414', '#2c3a36', '#8c7650']][tone]);
  for (let k = 0; k < 6; k++) {
    const y0 = h * (0.06 + k * 0.1);
    const sag = h * (0.1 + r() * 0.07);
    for (let i = 0; i <= 13; i++) {
      const p = i / 13;
      const x = p * w;
      const y = y0 + Math.sin(p * Math.PI) * sag;
      glow(g, x, y, w * (0.025 + k * 0.011), '#ffd391', 0.85);
      g.fillStyle = '#fff3d9';
      g.beginPath();
      g.arc(x, y, 2 + k * 0.5, 0, 7);
      g.fill();
    }
  }
  crowd(g, w, h, r, 3, 0.15, INK[1]);
};

const friends: Scene = (g, w, h, r, tone) => {
  sky(g, w, h, SKIES[tone], 0.9);
  glow(g, w * 0.5, h * 0.42, w * 0.75, '#ffc98a', 0.8);
  for (let i = 0; i < 22; i++) glow(g, r() * w, r() * h * 0.6, 14 + r() * 34, ['#ffdca4', '#ff9d6b', '#cfe6dc'][Math.floor(r() * 3)], 0.38);
  const n = 2 + (tone % 2);
  const coats = ['#1c1513', '#26201c', '#161a1c'];
  for (let i = 0; i < n; i++) {
    const x = w * (n === 2 ? 0.34 + i * 0.32 : 0.22 + i * 0.28);
    const s = h * (0.2 + r() * 0.025);
    const y = h * (0.47 + r() * 0.05);
    g.fillStyle = coats[i];
    g.beginPath();
    g.ellipse(x, y, s * 0.4, s * 0.5, 0, 0, 7);
    g.fill();
    if (i % 2 === 0) {
      g.beginPath();
      g.ellipse(x, y + s * 0.34, s * 0.5, s * 0.72, 0, 0, 7);
      g.fill();
    }
    g.beginPath();
    g.roundRect(x - s * 0.78, y + s * 0.52, s * 1.56, h, s * 0.5);
    g.fill();
    // A rim of evening light.
    g.strokeStyle = '#ffcf94';
    g.globalAlpha = 0.5;
    g.lineWidth = s * 0.025;
    g.beginPath();
    g.ellipse(x, y, s * 0.4, s * 0.5, 0, -1.25, 0.3);
    g.stroke();
    g.globalAlpha = 1;
  }
};

const confetti: Scene = (g, w, h, r, tone) => {
  stage(g, w, h, r, tone);
  const colors = ['#ffe6bd', '#ff8d5c', '#f7f0f2', '#8fc7bd', '#ffbfd9'];
  for (let i = 0; i < 260; i++) {
    g.save();
    g.translate(r() * w, r() * h * 0.82);
    g.rotate(r() * 6);
    g.fillStyle = colors[Math.floor(r() * colors.length)];
    g.globalAlpha = 0.55 + r() * 0.45;
    const s = 3 + r() * 8;
    g.fillRect(-s / 2, -s / 4, s, s * (0.25 + r() * 0.4));
    g.restore();
  }
};

function develop(g: G, w: number, h: number, r: Rnd): void {
  const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  v.addColorStop(0, '#0000');
  v.addColorStop(1, '#0006');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = r() > 0.5 ? '#ffffff0d' : '#0000000f';
    g.fillRect(r() * w, r() * h, 1.6, 1.6);
  }
}

async function paintedSamples(): Promise<Photo[]> {
  const scenes = [beach, stage, wheel, friends, planets, strings, moonlit, confetti];
  const sizes = [
    [480, 640],
    [640, 480],
    [432, 768],
  ];
  const out: Photo[] = [];
  for (let tone = 0; tone < 3; tone++) {
    for (const [i, scene] of scenes.entries()) {
      const [w, h] = sizes[(i + tone) % 3];
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext('2d') as unknown as G;
      const r = seeded(i * 100 + tone * 7 + 5);
      scene(g, w, h, r, tone);
      develop(g, w, h, r);
      out.push(await photoFromImage(await createImageBitmap(c), `sample-${i}-${tone}`));
    }
  }
  return out;
}

export async function loadSamples(): Promise<Photo[]> {
  try {
    const names = (await (await fetch(`${RELAY_URL}/samples.json`)).json()) as string[];
    const files = await Promise.allSettled(
      names.slice(0, 80).map(async (n) => {
        const res = await fetch(`${RELAY_URL}/samples/${encodeURIComponent(n)}`);
        return photoFromImage(await createImageBitmap(await res.blob()), `sample-${n}`);
      }),
    );
    const photos = files.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []));
    if (photos.length >= 8) return photos;
    return [...photos, ...(await paintedSamples())];
  } catch {
    return paintedSamples();
  }
}
