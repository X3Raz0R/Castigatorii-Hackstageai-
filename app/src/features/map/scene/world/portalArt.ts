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

const logo: Painter = (c, rand) => {
  const ground = c.createRadialGradient(256, 230, 30, 256, 256, 300);
  ground.addColorStop(0, '#ff7a45');
  ground.addColorStop(1, '#8f2410');
  c.fillStyle = ground;
  c.fillRect(0, 0, S, S);
  // Photos stand in circles round the mark.
  const tints = ['#f6d9b8', '#3f7f8f', '#f2a65a', '#5b4a78', '#d9e4da', '#b8465a', '#2f4c46'];
  for (const [many, far, w] of [[22, 218, 50], [15, 152, 50]] as const)
    for (let i = 0; i < many; i++) {
      // The inner circle is not full yet.
      if (far < 200 && i > 8) break;
      const a = (i / many) * Math.PI * 2 - Math.PI / 2;
      const [x, y] = [256 + Math.cos(a) * far, 256 + Math.sin(a) * far];
      c.fillStyle = tints[Math.floor(rand() * tints.length)];
      c.beginPath();
      c.roundRect(x - w / 2, y - w * 0.62, w, w * 1.24, 7);
      c.fill();
      disc(c, x, y - 6, w * 0.17, rand() < 0.5 ? '#8a5f4c' : '#e0b090');
      c.fillStyle = 'rgba(20,14,16,0.5)';
      c.beginPath();
      c.ellipse(x, y + w * 0.5, w * 0.3, w * 0.34, 0, Math.PI, 0);
      c.fill();
    }
  c.strokeStyle = '#fff6ee';
  c.lineWidth = 22;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(216, 306);
  c.lineTo(216, 262);
  c.arc(246, 262, 30, Math.PI, 0);
  c.lineTo(276, 306);
  c.stroke();
  disc(c, 296, 206, 14, '#ffd9a8');
};

const boulevard: Painter = (c, rand) => {
  sky(c, [[0, '#6f9cc4'], [0.4, '#c3d3d6'], [0.6, '#ffe2b4']]);
  const vx = 256;
  const vy = 292;
  glow(c, vx, vy - 20, 170, '#fff0cf', 0.95);
  // Old fronts on both sides, running to the vanishing point.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const k0 = 1 - i / 8;
      const k1 = 1 - (i + 1) / 8;
      const x0 = vx + side * (44 + 290 * k0 ** 1.8);
      const x1 = vx + side * (44 + 290 * k1 ** 1.8);
      const top = vy - (34 + 250 * k0 ** 1.5) * (0.9 + rand() * 0.2);
      const bottom = vy + 4 + 120 * k0 ** 1.6;
      c.fillStyle = pick(rand, ['#e6d3b3', '#d9bf9c', '#cfb8a4', '#ead9c0']);
      c.beginPath();
      c.moveTo(x0, top);
      c.lineTo(x1, vy - (vy - top) * 0.8);
      c.lineTo(x1, vy + (bottom - vy) * 0.7);
      c.lineTo(x0, bottom);
      c.closePath();
      c.fill();
      c.fillStyle = 'rgba(70,62,66,0.6)';
      const w = Math.abs(x0 - x1);
      for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 5; row++) c.fillRect(Math.min(x0, x1) + w * (0.16 + col * 0.28), vy - (vy - top) * (0.84 - row * 0.17), w * 0.13, (vy - top) * 0.085);
      }
    }
  }
  const road = c.createLinearGradient(0, vy, 0, S);
  road.addColorStop(0, '#a89a8c');
  road.addColorStop(1, '#4b484d');
  c.fillStyle = '#cdbfa9';
  c.beginPath();
  c.moveTo(vx - 44, vy + 2);
  c.lineTo(vx + 44, vy + 2);
  c.lineTo(S + 130, S);
  c.lineTo(-130, S);
  c.fill();
  c.fillStyle = road;
  c.beginPath();
  c.moveTo(vx - 24, vy + 2);
  c.lineTo(vx + 24, vy + 2);
  c.lineTo(S - 40, S);
  c.lineTo(40, S);
  c.fill();
  c.fillStyle = '#f4efe4';
  for (const lane of [-0.34, 0.34]) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) ** 2;
      const b = ((i + 0.5) / 9) ** 2;
      const at = (t: number): number => vx + lane * (24 + 192 * t);
      const w = 1 + a * 8;
      c.beginPath();
      c.moveTo(at(a) - w / 2, vy + 2 + a * 218);
      c.lineTo(at(a) + w / 2, vy + 2 + a * 218);
      c.lineTo(at(b) + w * 0.7, vy + 2 + b * 218);
      c.lineTo(at(b) - w * 0.7, vy + 2 + b * 218);
      c.fill();
    }
  }
  // Cars, far ones first.
  for (const [x, y, w, color] of [[250, 312, 18, '#e8e4dc'], [272, 324, 24, '#b5402f'], [226, 342, 36, '#2f4a63'], [300, 372, 56, '#f0c34a']] as const) {
    c.fillStyle = 'rgba(30,26,30,0.35)';
    c.fillRect(x - w * 0.54, y - w * 0.04, w * 1.08, w * 0.12);
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x - w / 2, y - w * 0.44, w, w * 0.42, w * 0.1);
    c.roundRect(x - w * 0.36, y - w * 0.76, w * 0.72, w * 0.4, w * 0.14);
    c.fill();
    c.fillStyle = '#2c3440';
    c.fillRect(x - w * 0.28, y - w * 0.68, w * 0.56, w * 0.22);
    c.fillStyle = '#ff5a3c';
    c.fillRect(x - w * 0.46, y - w * 0.34, w * 0.13, w * 0.1);
    c.fillRect(x + w * 0.33, y - w * 0.34, w * 0.13, w * 0.1);
  }
  // Rows of trees along the pavements.
  for (let i = 0; i < 7; i++) {
    const k = (i / 6) ** 2;
    for (const side of [-1, 1]) {
      const x = vx + side * (36 + 180 * k);
      const y = vy + 5 + 106 * k;
      const h = 24 + 148 * k;
      c.fillStyle = '#54402f';
      c.fillRect(x - h * 0.03, y - h * 0.5, h * 0.06, h * 0.5);
      for (let j = 0; j < 7; j++) disc(c, x + (rand() - 0.5) * h * 0.42, y - h * (0.5 + rand() * 0.36), h * (0.12 + rand() * 0.08), pick(rand, ['#5d8a48', '#4b763d', '#7aa356']));
    }
  }
};

const festival: Painter = (c, rand) => {
  sky(c, [[0, '#0f0b1c'], [0.5, '#3a1840'], [0.75, '#a03a68']]);
  glow(c, 256, 250, 230, '#ff86b8', 0.75);
  // Beams from the roof of the stage.
  c.globalCompositeOperation = 'lighter';
  const beams = ['#ff7ab4', '#7ad7ff', '#ffd27a', '#b48cff'];
  for (let i = 0; i < 12; i++) {
    const x = 116 + i * 25.5;
    const lean = (i - 5.5) * 34 + (rand() - 0.5) * 50;
    const g = c.createLinearGradient(x, 150, x + lean, 400);
    g.addColorStop(0, beams[i % 4] + '88');
    g.addColorStop(1, beams[i % 4] + '00');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - 2, 150);
    c.lineTo(x + 2, 150);
    c.lineTo(x + lean + 34, 400);
    c.lineTo(x + lean - 34, 400);
    c.fill();
  }
  c.globalCompositeOperation = 'source-over';
  c.strokeStyle = '#140d1c';
  c.lineWidth = 12;
  c.beginPath();
  c.moveTo(94, 330);
  c.lineTo(94, 146);
  c.quadraticCurveTo(256, 92, 418, 146);
  c.lineTo(418, 330);
  c.stroke();
  // The screen at the back, with the one who plays in front of it.
  const wall = c.createLinearGradient(160, 180, 352, 300);
  wall.addColorStop(0, '#ffd9a0');
  wall.addColorStop(0.5, '#ff8ab8');
  wall.addColorStop(1, '#8f7bff');
  c.fillStyle = wall;
  c.fillRect(160, 184, 192, 112);
  person(c, 256, 302, 76, '#1a0d20');
  c.fillStyle = '#1a0d20';
  c.fillRect(214, 272, 84, 32);
  c.fillRect(88, 302, 336, 30);
  for (let i = 0; i < 12; i++) {
    glow(c, 116 + i * 25.5, 148, 16, '#fff0d8', 0.9);
    disc(c, 116 + i * 25.5, 148, 3.5, '#fffaf0');
  }
  for (let i = 0; i < 70; i++) {
    c.fillStyle = pick(rand, ['#ffd27a', '#ff9ac6', '#8fe0ff', '#fff4e0']);
    c.fillRect(90 + rand() * 340, 110 + rand() * 250, 3, 4);
  }
  // The crowd, hands up.
  for (let row = 0; row < 4; row++) {
    const tone = ['#5a2547', '#3d1835', '#241024', '#130a16'][row];
    for (let x = -10 + rand() * 12; x < S + 10; x += 17 + row * 7) {
      const y = 350 + row * 36 + rand() * 10;
      const r = 7 + row * 3.4;
      disc(c, x, y, r, tone);
      c.beginPath();
      c.roundRect(x - r * 1.5, y + r * 0.9, r * 3, 120, r);
      c.fill();
      if (rand() < 0.42) {
        c.strokeStyle = tone;
        c.lineWidth = r * 0.62;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x + r, y + r * 1.4);
        c.lineTo(x + r * (1.1 + rand() * 0.8), y - r * (1.8 + rand()));
        c.stroke();
      }
    }
  }
};

const kepra: Painter = (c, rand) => {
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

const mirror: Painter = (c, rand) => {
  const silver = c.createLinearGradient(0, 0, S, S);
  for (const [at, color] of [[0, '#8fa3b2'], [0.3, '#e9f0f3'], [0.48, '#b4c3cd'], [0.7, '#f5f8f8'], [1, '#7f93a3']] as const) silver.addColorStop(at, color);
  c.fillStyle = silver;
  c.fillRect(0, 0, S, S);
  glow(c, 256, 210, 190, '#ffffff', 0.9);
  // Somebody looking at themselves, dressed for the festival.
  const figure = (alpha: number, dx: number): void => {
    c.globalAlpha = alpha;
    disc(c, 256 + dx, 206, 40, '#8a5f4c');
    c.fillStyle = '#2d2129';
    c.beginPath();
    c.ellipse(256 + dx, 186, 44, 30, 0, Math.PI, 0);
    c.fill();
    c.beginPath();
    c.roundRect(222 + dx, 196, 30, 18, 8);
    c.roundRect(260 + dx, 196, 30, 18, 8);
    c.rect(250 + dx, 200, 12, 4);
    c.fill();
    c.fillStyle = '#ff9acb';
    c.beginPath();
    c.roundRect(176 + dx, 258, 160, 260, 54);
    c.fill();
    c.fillStyle = '#fff2f8';
    disc(c, 256 + dx, 334, 24, '#fff2f8');
    disc(c, 256 + dx, 334, 14, '#ff9acb');
    c.globalAlpha = 1;
  };
  figure(0.22, -34);
  figure(1, 0);
  // Streaks of light across the glass.
  c.save();
  c.translate(256, 256);
  c.rotate(-0.7);
  for (const [x, w, a] of [[-150, 46, 0.5], [-88, 14, 0.42], [120, 30, 0.36], [166, 8, 0.4]]) {
    c.fillStyle = `rgba(255,255,255,${a})`;
    c.fillRect(x, -400, w, 800);
  }
  c.restore();
  for (let i = 0; i < 16; i++) {
    const x = 110 + rand() * 292;
    const y = 100 + rand() * 290;
    glow(c, x, y, 12, '#ffffff', 0.9);
  }
};

const golf: Painter = (c, rand) => {
  sky(c, [[0, '#15203f'], [0.5, '#4b6ea0'], [0.8, '#f2c48f']]);
  c.fillStyle = '#fff6e0';
  for (let i = 0; i < 90; i++) c.fillRect(rand() * S, rand() * 230, 1 + rand() * 1.6, 1 + rand() * 1.6);
  glow(c, 138, 150, 70, '#fff1c9', 0.8);
  disc(c, 138, 150, 20, '#fff6dc');
  // A planet you could walk around in a minute.
  const [x, y, r] = [256, 452, 226];
  glow(c, x, y - 10, r * 1.22, '#d9f2a0', 0.5);
  const grass = c.createRadialGradient(x - 60, y - 150, 20, x, y, r);
  grass.addColorStop(0, '#a6dc62');
  grass.addColorStop(0.6, '#5faa45');
  grass.addColorStop(1, '#2c6a3a');
  c.fillStyle = grass;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.save();
  c.clip();
  c.fillStyle = 'rgba(226,250,160,0.26)';
  for (let i = -5; i < 6; i += 2) c.fillRect(x + i * 42, y - r, 42, r * 2);
  c.fillStyle = '#f2dca6';
  c.beginPath();
  c.ellipse(150, 344, 44, 16, -0.3, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#7cc9e8';
  c.beginPath();
  c.ellipse(352, 398, 56, 20, 0.35, 0, Math.PI * 2);
  c.fill();
  c.restore();
  for (const [tx, ty, h] of [[112, 290, 54], [388, 280, 62], [418, 312, 44]]) {
    c.fillStyle = '#5b3f2c';
    c.fillRect(tx - 3, ty - h * 0.4, 6, h * 0.4);
    for (let i = 0; i < 6; i++) disc(c, tx + (rand() - 0.5) * h * 0.4, ty - h * (0.45 + rand() * 0.35), h * 0.2, pick(rand, ['#3f8a44', '#58a34c', '#2f7440']));
  }
  // The hole, its flag and the ball on the way.
  c.fillStyle = '#17331f';
  c.beginPath();
  c.ellipse(284, 268, 18, 6, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fbf6ea';
  c.fillRect(281, 126, 6, 142);
  c.fillStyle = '#ff5f4a';
  c.beginPath();
  c.moveTo(287, 128);
  c.lineTo(368, 154);
  c.lineTo(287, 182);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 6; i++) disc(c, 204 + i * 11, 318 - i * 6, 2.4, 'rgba(255,255,255,0.75)');
  disc(c, 190, 326, 13, '#ffffff');
};

const PAINTERS: Record<string, Painter> = {
  'gate-tokyo': tokyo,
  'gate-logo': logo,
  'gate-boulevard': boulevard,
  'gate-festival': festival,
  'gate-kepra': kepra,
  'gate-mirror': mirror,
  'gate-golf': golf,
};
const ORDER = Object.keys(PAINTERS);

export function portalCell(gateId: string): [number, number] {
  const i = Math.max(0, ORDER.indexOf(gateId));
  return [i % PORTAL_CELLS, Math.floor(i / PORTAL_CELLS)];
}

/**
 * The generated pictures, side by side in this order; null when the file is missing.
 * None now: those in map-portals.webp are of portals that are gone, so the three left are painted and the file is not fetched.
 */
const PICTURED: string[] = [];
let pictures: Promise<HTMLImageElement | null> | null = null;

export function portalPictures(): Promise<HTMLImageElement | null> {
  pictures ??= new Promise((done) => {
    if (!PICTURED.length) return done(null);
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
