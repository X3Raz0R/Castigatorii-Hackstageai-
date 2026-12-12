/**
 * The places inside the portals, on one canvas atlas. All are painted in code,
 * in 512 × 512 squares whose middle the ring shows; the three big portals swap
 * theirs for the pictures of the approved drawing (map-portals.webp) once that
 * file has loaded.
 */
import { mulberry32 } from '../geometry';

const S = 512;
/** The atlas is this many places wide and tall. */
export const PORTAL_CELLS = 3;
type Ctx = CanvasRenderingContext2D;
type Painter = (c: Ctx, rand: () => number) => void;

function sky(c: Ctx, stops: [number, string][]): void {
  const g = c.createLinearGradient(0, 0, 0, S);
  for (const [at, color] of stops) g.addColorStop(at, color);
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
}

function glow(c: Ctx, x: number, y: number, r: number, color: string, alpha = 1): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  const a = (k: number): string => color + Math.round(k * alpha * 255).toString(16).padStart(2, '0');
  g.addColorStop(0, a(1));
  g.addColorStop(0.4, a(0.35));
  g.addColorStop(1, a(0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

function disc(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function ridge(c: Ctx, rand: () => number, y: number, height: number, color: string, step = 26, sharp = false): void {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(-10, S);
  let px = -10;
  let py = y - rand() * height;
  c.lineTo(px, py);
  while (px < S + 20) {
    const nx = px + step * (0.6 + rand());
    const ny = y - rand() * height;
    if (sharp) c.lineTo(nx, ny);
    else c.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
    px = nx;
    py = ny;
  }
  c.lineTo(S + 10, S);
  c.closePath();
  c.fill();
}

function person(c: Ctx, x: number, y: number, h: number, color: string): void {
  disc(c, x, y - h * 0.88, h * 0.1, color);
  c.beginPath();
  c.roundRect(x - h * 0.13, y - h * 0.77, h * 0.26, h * 0.46, h * 0.09);
  c.fill();
  c.fillRect(x - h * 0.1, y - h * 0.4, h * 0.08, h * 0.4);
  c.fillRect(x + h * 0.02, y - h * 0.4, h * 0.08, h * 0.4);
}

const pick = <T>(rand: () => number, list: readonly T[]): T => list[Math.floor(rand() * list.length)];

const tokyo: Painter = (c, rand) => {
  sky(c, [[0, '#141a2c'], [0.45, '#3a2c3c'], [0.62, '#8a5040']]);
  const vx = 268;
  const vy = 300;
  glow(c, vx, vy - 10, 190, '#ffb070', 0.8);
  // Two walls of buildings running to the vanishing point.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const k0 = 1 - i / 9;
      const k1 = 1 - (i + 1) / 9;
      const x0 = vx + side * (26 + 300 * k0 ** 1.7);
      const x1 = vx + side * (26 + 300 * k1 ** 1.7);
      const top = vy - (60 + 360 * k0 ** 1.4) * (0.82 + rand() * 0.3);
      const bottom = vy + 8 + 150 * k0 ** 1.5;
      const tone = 22 + rand() * 18 + (1 - k0) * 34;
      c.fillStyle = `rgb(${tone + 12},${tone + 3},${tone + 4})`;
      c.beginPath();
      c.moveTo(x0, top);
      c.lineTo(x1, vy - (vy - top) * 0.82);
      c.lineTo(x1, vy + (bottom - vy) * 0.72);
      c.lineTo(x0, bottom);
      c.closePath();
      c.fill();
      const w = Math.abs(x0 - x1);
      for (let j = 0; j < 14; j++) {
        c.fillStyle = rand() < 0.6 ? 'rgba(255,205,140,0.75)' : 'rgba(170,205,205,0.5)';
        c.fillRect(Math.min(x0, x1) + rand() * w, top + 14 + rand() * (vy - top - 20), 2 + k0 * 7, 2 + k0 * 5);
      }
      // Upright shop signs with made-up strokes.
      for (let j = 0; j < 2; j++) {
        const sw = 8 + 26 * k0;
        const sh = 26 + 92 * k0;
        const sx = (x0 + x1) / 2 - side * (sw * (0.7 + j * 1.05)) - sw / 2;
        const sy = vy - 40 - rand() * 170 * k0 - sh * 0.4;
        const color = pick(rand, ['#e8503c', '#f5e7cf', '#f2a33c', '#4fb0a6', '#e86f86', '#f7d56a']);
        glow(c, sx + sw / 2, sy + sh / 2, sh * 0.95, color, 0.32);
        c.fillStyle = color;
        c.beginPath();
        c.roundRect(sx, sy, sw, sh, 2);
        c.fill();
        c.strokeStyle = color === '#f5e7cf' || color === '#f7d56a' ? '#5a1d18' : '#fff3df';
        c.lineWidth = Math.max(1, sw * 0.08);
        for (let g = 0; g < 4; g++) {
          const gy = sy + sh * (0.14 + g * 0.22);
          c.beginPath();
          c.moveTo(sx + sw * 0.22, gy);
          c.lineTo(sx + sw * 0.78, gy + (rand() - 0.5) * 4);
          c.moveTo(sx + sw * (0.35 + rand() * 0.3), gy - sh * 0.05);
          c.lineTo(sx + sw * (0.35 + rand() * 0.3), gy + sh * 0.1);
          c.stroke();
        }
      }
    }
  }
  // Wet street with the signs smeared in it.
  const road = c.createLinearGradient(0, vy, 0, S);
  road.addColorStop(0, '#7a4a38');
  road.addColorStop(1, '#17131a');
  c.fillStyle = road;
  c.beginPath();
  c.moveTo(vx - 26, vy + 6);
  c.lineTo(vx + 26, vy + 6);
  c.lineTo(S + 60, S);
  c.lineTo(-60, S);
  c.closePath();
  c.fill();
  for (let i = 0; i < 46; i++) {
    const y = vy + 14 + rand() ** 0.8 * 196;
    const spread = (y - vy) * 1.45;
    c.fillStyle = pick(rand, ['rgba(232,80,60,0.34)', 'rgba(242,163,60,0.34)', 'rgba(79,176,166,0.26)', 'rgba(255,236,200,0.3)']);
    c.fillRect(vx + (rand() * 2 - 1) * spread, y, 3 + rand() * 9, 10 + rand() * 42);
  }
  c.fillStyle = 'rgba(240,226,205,0.55)';
  for (let i = 0; i < 7; i++) {
    const x = 92 + i * 52;
    c.beginPath();
    c.moveTo(x, 436);
    c.lineTo(x + 26, 436);
    c.lineTo(x + 20 + (x - vx) * 0.12, 470);
    c.lineTo(x - 12 + (x - vx) * 0.12, 470);
    c.fill();
  }
  for (let i = 0; i < 16; i++) {
    const y = vy + 18 + rand() * 120;
    person(c, vx + (rand() * 2 - 1) * (y - vy) * 1.1, y, (y - vy) * 0.6 + 12, '#15101a');
  }
  for (let i = 0; i < 9; i++) {
    const x = 70 + i * 46;
    const y = 120 + Math.sin((i / 8) * Math.PI) * 34;
    glow(c, x, y, 26, '#ff8a50', 0.6);
    c.fillStyle = '#f0643c';
    c.beginPath();
    c.ellipse(x, y, 9, 12, 0, 0, Math.PI * 2);
    c.fill();
  }
};

const rio: Painter = (c, rand) => {
  sky(c, [[0, '#4b4a66'], [0.22, '#b0626a'], [0.42, '#f09a58'], [0.56, '#ffd48a']]);
  glow(c, 330, 262, 230, '#fff0b8', 1);
  disc(c, 330, 258, 30, '#fff6d8');
  // Rounded granite hills.
  const hill = (x: number, w: number, h: number, color: string): void => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x - w, 300);
    c.bezierCurveTo(x - w * 0.55, 300, x - w * 0.5, 300 - h, x, 300 - h);
    c.bezierCurveTo(x + w * 0.5, 300 - h, x + w * 0.62, 300, x + w, 300);
    c.closePath();
    c.fill();
  };
  hill(470, 150, 70, '#a56a62');
  hill(60, 190, 92, '#96606a');
  hill(205, 88, 138, '#5d4252');
  hill(126, 92, 66, '#4c3847');
  const water = c.createLinearGradient(0, 298, 0, 396);
  water.addColorStop(0, '#f3b070');
  water.addColorStop(1, '#3f7076');
  c.fillStyle = water;
  c.fillRect(0, 298, S, 110);
  c.fillStyle = 'rgba(255,246,215,0.7)';
  for (let i = 0; i < 60; i++) {
    const y = 302 + rand() * 84;
    c.fillRect(330 + (rand() * 2 - 1) * (12 + (y - 298) * 0.8), y, 8 + rand() * 22, 1.6);
  }
  const beach = (): void => {
    c.beginPath();
    c.moveTo(0, 392);
    c.bezierCurveTo(150, 372, 330, 414, S, 386);
  };
  beach();
  c.lineTo(S, S);
  c.lineTo(0, S);
  c.fillStyle = '#e9c48e';
  c.fill();
  c.strokeStyle = 'rgba(255,250,238,0.85)';
  c.lineWidth = 5;
  beach();
  c.stroke();
  for (let i = 0; i < 11; i++) {
    const x = rand() * S;
    const y = 418 + rand() * 70;
    c.fillStyle = ['#d9573c', '#f4ead6', '#e8a53c', '#4d8f86'][i % 4];
    c.beginPath();
    c.ellipse(x, y, 24, 10, 0, Math.PI, 0);
    c.fill();
    c.fillRect(x - 1, y, 2, 18);
  }
  const palm = (x: number, y: number, h: number, lean: number): void => {
    c.strokeStyle = '#3a2630';
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + lean * 0.3, y - h * 0.6, x + lean, y - h);
    c.stroke();
    c.lineWidth = 6;
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI + (i / 8) * Math.PI + 0.05;
      c.beginPath();
      c.moveTo(x + lean, y - h);
      c.quadraticCurveTo(x + lean + Math.cos(a) * 46, y - h + Math.sin(a) * 46 - 14, x + lean + Math.cos(a) * 92, y - h + Math.sin(a) * 34 + 26);
      c.stroke();
    }
  };
  palm(66, 470, 250, 44);
  palm(452, 480, 300, -34);
};

const berlin: Painter = (c, rand) => {
  sky(c, [[0, '#26303f'], [0.4, '#5d5560'], [0.62, '#d98f5f']]);
  glow(c, 256, 320, 240, '#ffc07a', 0.6);
  const block = (x: number, w: number, h: number, tone: string): void => {
    c.fillStyle = tone;
    c.fillRect(x, 330 - h, w, h);
    for (let wy = 340 - h; wy < 322; wy += 13) {
      for (let wx = x + 6; wx < x + w - 6; wx += 11) {
        if (rand() < 0.42) continue;
        c.fillStyle = rand() < 0.8 ? 'rgba(255,206,138,0.85)' : 'rgba(255,240,210,0.9)';
        c.fillRect(wx, wy, 5, 7);
      }
    }
  };
  // The tower with its ball.
  c.fillStyle = '#2b2a33';
  c.fillRect(303, 70, 4, 60);
  c.beginPath();
  c.moveTo(299, 128);
  c.lineTo(311, 128);
  c.lineTo(315, 330);
  c.lineTo(295, 330);
  c.fill();
  disc(c, 305, 146, 23, '#8d8688');
  c.fillStyle = '#ffdca6';
  c.fillRect(283, 143, 44, 5);
  block(-10, 92, 118, '#3a3036');
  block(78, 66, 92, '#453639');
  block(142, 84, 132, '#33292f');
  block(222, 62, 84, '#4a3a3b');
  block(330, 76, 104, '#3b3036');
  block(404, 120, 140, '#32282e');
  c.fillStyle = '#2d2530';
  c.beginPath();
  c.moveTo(142, 198);
  c.lineTo(184, 168);
  c.lineTo(226, 198);
  c.fill();
  // The river and the lights in it.
  const water = c.createLinearGradient(0, 330, 0, S);
  water.addColorStop(0, '#8f5f4a');
  water.addColorStop(1, '#141a22');
  c.fillStyle = water;
  c.fillRect(0, 344, S, S - 344);
  c.fillStyle = '#1d181d';
  c.fillRect(0, 326, S, 20);
  for (let i = 0; i < 90; i++) {
    const y = 350 + rand() ** 1.3 * 130;
    c.fillStyle = `rgba(255,${190 + rand() * 40},${120 + rand() * 50},${0.5 - (y - 350) / 340})`;
    c.fillRect(rand() * S, y, 3 + rand() * 5, 6 + rand() * 18);
  }
  // Iron bridge with a yellow train.
  c.fillStyle = '#1a161b';
  c.fillRect(0, 396, S, 15);
  c.lineWidth = 8;
  c.strokeStyle = '#1a161b';
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.arc(64 + i * 128, 452, 56, Math.PI, 0);
    c.stroke();
  }
  c.fillStyle = '#eeb02f';
  c.beginPath();
  c.roundRect(92, 368, 268, 28, 6);
  c.fill();
  for (let i = 0; i < 12; i++) {
    c.fillStyle = i % 2 ? '#3a2d22' : '#ffe9b8';
    c.fillRect(102 + i * 21.5, 374, 14, 10);
  }
};

const seoul: Painter = (c, rand) => {
  sky(c, [[0, '#1d2733'], [0.4, '#4c4250'], [0.66, '#c07a56']]);
  glow(c, 360, 110, 110, '#f6e6c2', 0.55);
  disc(c, 360, 110, 26, '#f8eccd');
  ridge(c, rand, 290, 70, '#4a3d4a', 60);
  ridge(c, rand, 318, 46, '#33303a', 44);
  c.fillStyle = '#27242c';
  c.fillRect(150, 150, 5, 96);
  c.fillStyle = '#e9b478';
  c.fillRect(144, 176, 17, 12);
  // Tiled roofs with lifted eaves, stepping down the hill.
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const x = 70 + (i % 3) * 178 - row * 46;
    const y = 318 + row * 62;
    const w = 108 + row * 26;
    c.fillStyle = '#f0cf9a';
    c.fillRect(x - w * 0.36, y, w * 0.72, 46);
    c.fillStyle = '#5a3527';
    for (let k = 0; k < 6; k++) c.fillRect(x - w * 0.36 + k * w * 0.142, y, 4, 46);
    c.fillStyle = ['#232831', '#1e232b', '#191d25'][row];
    c.beginPath();
    c.moveTo(x - w * 0.62, y - 2);
    c.quadraticCurveTo(x - w * 0.36, y - 4, x - w * 0.3, y - 34);
    c.lineTo(x + w * 0.3, y - 34);
    c.quadraticCurveTo(x + w * 0.36, y - 4, x + w * 0.62, y - 2);
    c.lineTo(x + w * 0.5, y + 8);
    c.lineTo(x - w * 0.5, y + 8);
    c.fill();
    c.strokeStyle = 'rgba(190,180,170,0.25)';
    c.lineWidth = 2;
    for (let k = -4; k <= 4; k++) {
      c.beginPath();
      c.moveTo(x + k * w * 0.066, y - 32);
      c.lineTo(x + k * w * 0.11, y + 4);
      c.stroke();
    }
  }
  for (let i = 0; i < 22; i++) {
    const x = rand() * S;
    const y = 330 + rand() * 150;
    const color = pick(rand, ['#ff7a4a', '#ffd27a', '#f4ede0', '#7fb89a']);
    glow(c, x, y, 30, color, 0.65);
    disc(c, x, y, 8, color);
  }
};

const vantor: Painter = (c, rand) => {
  sky(c, [[0, '#7a2f1c'], [0.3, '#d8622c'], [0.6, '#ffb45c']]);
  glow(c, 350, 170, 170, '#fff0c0', 1);
  disc(c, 350, 168, 40, '#fff4d4');
  glow(c, 250, 214, 70, '#ffe2a8', 0.9);
  disc(c, 250, 214, 14, '#fff0cc');
  ridge(c, rand, 306, 60, '#c9592c', 50, true);
  // Stone arches.
  c.strokeStyle = '#8c351d';
  for (const [x, y, r, w] of [[150, 330, 78, 30], [402, 322, 46, 20]]) {
    c.lineWidth = w;
    c.beginPath();
    c.ellipse(x, y, r, r * 1.1, 0, Math.PI, 0);
    c.stroke();
  }
  ridge(c, rand, 352, 40, '#a84523', 70);
  ridge(c, rand, 400, 44, '#7d2f1a', 90);
  ridge(c, rand, 462, 40, '#511d13', 110);
  c.fillStyle = 'rgba(255,214,150,0.35)';
  for (let i = 0; i < 130; i++) c.fillRect(rand() * S, 120 + rand() * 360, 1 + rand() * 2.5, 1);
  person(c, 268, 418, 34, '#2c0f0c');
};

const lumo: Painter = (c, rand) => {
  sky(c, [[0, '#0a1519'], [0.5, '#1d3f45'], [0.75, '#7fb5ad']]);
  c.fillStyle = '#eaf4ee';
  for (let i = 0; i < 120; i++) c.fillRect(rand() * S, rand() * 250, 1 + rand() * 1.5, 1 + rand() * 1.5);
  // Curtains of light.
  const curtain = ['rgba(150,235,195,0.30)', 'rgba(235,220,160,0.22)', 'rgba(120,210,200,0.28)'];
  for (let k = 0; k < 3; k++) {
    for (let x = 0; x < S; x += 3) {
      const y = 130 + k * 34 + Math.sin(x * 0.015 + k * 2) * 42 + Math.sin(x * 0.04 + k) * 12;
      const h = 70 + Math.sin(x * 0.09 + k * 4) * 30;
      const g = c.createLinearGradient(0, y - h, 0, y);
      g.addColorStop(0, 'rgba(150,230,190,0)');
      g.addColorStop(1, curtain[k]);
      c.fillStyle = g;
      c.fillRect(x, y - h, 3, h);
    }
  }
  ridge(c, rand, 330, 110, '#5d918f', 44, true);
  ridge(c, rand, 360, 80, '#3a6a6c', 38, true);
  const ice = c.createLinearGradient(0, 360, 0, S);
  ice.addColorStop(0, '#cfe6dd');
  ice.addColorStop(1, '#1b4249');
  c.fillStyle = ice;
  c.beginPath();
  c.moveTo(0, 372);
  c.quadraticCurveTo(240, 346, S, 380);
  c.lineTo(S, S);
  c.lineTo(0, S);
  c.fill();
  for (const [x, y, h, w] of [[92, 430, 150, 46], [140, 452, 90, 34], [392, 436, 180, 52], [440, 462, 110, 40], [340, 470, 70, 28]]) {
    c.fillStyle = '#e9f5ef';
    c.beginPath();
    c.moveTo(x - w / 2, y);
    c.lineTo(x - 4, y - h);
    c.lineTo(x, y);
    c.fill();
    c.fillStyle = '#7fb4b0';
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - 4, y - h);
    c.lineTo(x + w / 2, y);
    c.fill();
  }
};

const orbita: Painter = (c, rand) => {
  sky(c, [[0, '#0b0a10'], [0.6, '#2c1f22'], [0.8, '#6b4836']]);
  c.fillStyle = '#fff3dc';
  for (let i = 0; i < 170; i++) c.fillRect(rand() * S, rand() * 340, 1 + rand() * 1.6, 1 + rand() * 1.6);
  c.save();
  c.translate(270, 200);
  c.rotate(-0.32);
  const rings = (back: boolean): void => {
    for (let k = 0; k < 16; k++) {
      c.strokeStyle = `rgba(${230 - k * 5},${196 - k * 5},${146 - k * 4},${k % 5 === 3 ? 0.1 : 0.62})`;
      c.lineWidth = 6;
      c.beginPath();
      c.ellipse(0, 0, 150 + k * 6, 30 + k * 1.5, 0, back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI);
      c.stroke();
    }
  };
  rings(true);
  const globe = c.createLinearGradient(0, -112, 0, 112);
  const bands = ['#e9c48c', '#c98f58', '#f0d6a8', '#b87a4a', '#dcb07a'];
  for (let i = 0; i <= 14; i++) globe.addColorStop(i / 14, bands[i % 5]);
  c.fillStyle = globe;
  c.beginPath();
  c.arc(0, 0, 112, 0, Math.PI * 2);
  c.fill();
  const night = c.createRadialGradient(-46, -40, 30, 10, 10, 150);
  night.addColorStop(0, 'rgba(14,8,10,0)');
  night.addColorStop(1, 'rgba(14,8,10,0.92)');
  c.fillStyle = night;
  c.beginPath();
  c.arc(0, 0, 113, 0, Math.PI * 2);
  c.fill();
  rings(false);
  c.restore();
  ridge(c, rand, 392, 46, '#4a3430', 46, true);
  ridge(c, rand, 436, 34, '#2c1e1e', 60);
  c.fillStyle = '#1a1112';
  for (let i = 0; i < 9; i++) {
    c.beginPath();
    c.ellipse(rand() * S, 446 + rand() * 50, 16 + rand() * 22, 5 + rand() * 4, 0, 0, Math.PI * 2);
    c.fill();
  }
};

const PAINTERS: Record<string, Painter> = {
  'gate-tokyo': tokyo,
  'gate-rio': rio,
  'gate-berlin': berlin,
  'gate-seoul': seoul,
  'gate-vantor': vantor,
  'gate-lumo': lumo,
  'gate-orbita': orbita,
};
const ORDER = Object.keys(PAINTERS);

export function portalCell(gateId: string): [number, number] {
  const i = Math.max(0, ORDER.indexOf(gateId));
  return [i % PORTAL_CELLS, Math.floor(i / PORTAL_CELLS)];
}

/** The generated pictures, side by side in this order; null when the file is missing. */
const PICTURED = ['gate-tokyo', 'gate-rio', 'gate-vantor'];
let pictures: Promise<HTMLImageElement | null> | null = null;

export function portalPictures(): Promise<HTMLImageElement | null> {
  pictures ??= new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = '/map-portals.webp';
  });
  return pictures;
}

/** Puts a generated picture over a painted one. False when the place has none. */
export function drawPicture(c: Ctx, img: HTMLImageElement | null, gateId: string, x: number, y: number, size: number): boolean {
  const i = PICTURED.indexOf(gateId);
  if (!img || i < 0) return false;
  const h = img.naturalHeight;
  c.drawImage(img, i * h, 0, h, h, x, y, size, size);
  return true;
}

/** Paints one place on its own canvas (the place sheet shows it as a round window). */
export function paintPortal(gateId: string, size: number): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  const c = el.getContext('2d');
  const paint = PAINTERS[gateId];
  if (c && paint) {
    c.scale(size / S, size / S);
    paint(c, mulberry32(gateId.length * 97 + gateId.charCodeAt(5)));
  }
  return el;
}

/** The painted atlas at once; `onChange` when the generated pictures have been drawn into it. */
export function portalAtlas(onChange: () => void): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = el.height = S * PORTAL_CELLS;
  const c = el.getContext('2d');
  if (c) {
    for (const id of ORDER) {
      const [x, y] = portalCell(id);
      c.drawImage(paintPortal(id, S), x * S, y * S);
    }
    void portalPictures().then((img) => {
      const drawn = ORDER.filter((id) => {
        const [x, y] = portalCell(id);
        return drawPicture(c, img, id, x * S, y * S, S);
      });
      if (drawn.length) onChange();
    });
  }
  return el;
}
