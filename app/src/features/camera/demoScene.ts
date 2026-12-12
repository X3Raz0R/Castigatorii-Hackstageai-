/**
 * Stand-in for the camera in a browser without one: a flat-colour dusk beach
 * (back) and two friends in front of the stage (front). Only for development
 * and desktop previews; the phone app never uses it.
 */
import type { Facing } from './useCamera';

const W = 1080;
const H = 1920;

type Ctx = CanvasRenderingContext2D;

function disc(c: Ctx, x: number, y: number, r: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function sky(c: Ctx, horizon: number): void {
  const bands = ['#2A1C33', '#4A2A47', '#7A3C55', '#B0555C', '#DE7E62', '#F2A873'];
  const h = horizon / bands.length;
  bands.forEach((col, i) => {
    c.fillStyle = col;
    c.fillRect(0, i * h, W, h + 2);
  });
}

function wheel(c: Ctx, x: number, y: number, r: number, t: number): void {
  c.strokeStyle = '#1D1220';
  c.lineWidth = 12;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 5;
  for (let i = 0; i < 12; i++) {
    const a = t * 0.12 + (i * Math.PI) / 6;
    const gx = x + Math.cos(a) * r;
    const gy = y + Math.sin(a) * r;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(gx, gy);
    c.stroke();
    disc(c, gx, gy + 16, 20, '#1D1220');
    disc(c, gx, gy + 14, 7, i % 3 ? '#FFD9A8' : '#FFA0D1');
  }
  c.lineWidth = 16;
  c.beginPath();
  c.moveTo(x - r * 0.55, y + r * 1.3);
  c.lineTo(x, y);
  c.lineTo(x + r * 0.55, y + r * 1.3);
  c.stroke();
}

function stage(c: Ctx, x: number, y: number, s: number, t: number): void {
  c.fillStyle = '#1D1220';
  c.beginPath();
  c.moveTo(x - 250 * s, y);
  c.lineTo(x - 250 * s, y - 120 * s);
  c.arc(x, y - 120 * s, 250 * s, Math.PI, 0);
  c.lineTo(x + 250 * s, y);
  c.fill();
  c.fillStyle = '#F7E3D0';
  c.beginPath();
  c.arc(x, y - 110 * s, 190 * s, Math.PI, 0);
  c.lineTo(x + 190 * s, y);
  c.lineTo(x - 190 * s, y);
  c.fill();
  for (let i = 0; i < 7; i++) {
    const on = (Math.floor(t * 3) + i) % 3 === 0;
    const a = Math.PI + (Math.PI * (i + 0.5)) / 7;
    disc(c, x + Math.cos(a) * 220 * s, y - 115 * s + Math.sin(a) * 220 * s, 11 * s, on ? '#FFF4DF' : '#C9737B');
  }
}

function person(c: Ctx, x: number, y: number, s: number, color: string, arm: boolean): void {
  disc(c, x, y, 34 * s, color);
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x - 62 * s, y + 40 * s, 124 * s, 320 * s, 56 * s);
  c.fill();
  if (arm) {
    c.strokeStyle = color;
    c.lineWidth = 30 * s;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x + 44 * s, y + 74 * s);
    c.lineTo(x + 92 * s, y - 70 * s);
    c.stroke();
  }
}

function beach(c: Ctx, t: number): void {
  const horizon = 1020;
  sky(c, horizon);
  disc(c, 640, horizon - 60, 150, '#FFD9A8');
  c.fillStyle = '#33304F';
  c.fillRect(0, horizon, W, 330);
  for (let i = 0; i < 9; i++) {
    const y = horizon + 18 + i * 34;
    const w = 260 - i * 16 + Math.sin(t * 1.4 + i) * 26;
    c.fillStyle = i % 2 ? '#B0555C' : '#F2A873';
    c.fillRect(640 - w / 2 + Math.sin(t + i * 1.7) * 14, y, w, 8);
  }
  wheel(c, 345, 945, 215, t);
  stage(c, 790, horizon + 250, 0.62, t);
  c.fillStyle = '#4B2E3A';
  c.beginPath();
  c.moveTo(0, 1250);
  c.quadraticCurveTo(540, 1180, W, 1290);
  c.lineTo(W, H);
  c.lineTo(0, H);
  c.fill();
  for (let i = 0; i < 9; i++) {
    const bob = Math.sin(t * 5 + i * 1.3) * 12;
    person(c, 60 + i * 122, 1420 + (i % 3) * 46 + bob, 1.05, i % 2 ? '#150D14' : '#21141E', i % 3 === 1);
  }
}

function friends(c: Ctx, t: number): void {
  sky(c, H * 0.72);
  c.fillStyle = '#33304F';
  c.fillRect(0, H * 0.72, W, H);
  stage(c, 540, 1130, 1.5, t);
  const sway = Math.sin(t * 1.6) * 10;
  const face = (x: number, y: number, r: number, skin: string, hair: string, shirt: string) => {
    c.fillStyle = shirt;
    c.beginPath();
    c.roundRect(x - r * 1.9, y + r * 1.15, r * 3.8, 1100, r * 1.1);
    c.fill();
    disc(c, x, y - r * 0.22, r * 1.16, hair);
    c.fillStyle = skin;
    c.fillRect(x - r * 0.34, y + r * 0.6, r * 0.68, r * 0.8);
    disc(c, x, y, r, skin);
    c.fillStyle = hair;
    c.beginPath();
    c.arc(x, y - r * 0.2, r * 1.02, Math.PI * 1.02, Math.PI * 1.98);
    c.fill();
    disc(c, x - r * 0.36, y + r * 0.02, r * 0.08, '#21141E');
    disc(c, x + r * 0.36, y + r * 0.02, r * 0.08, '#21141E');
    c.strokeStyle = '#21141E';
    c.lineWidth = r * 0.07;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(x, y + r * 0.24, r * 0.34, Math.PI * 0.15, Math.PI * 0.85);
    c.stroke();
  };
  face(350 + sway, 1130, 165, '#E5A98A', '#3A1F28', '#FFA0D1');
  face(740 - sway, 1060, 175, '#B87858', '#1D1220', '#F7E3D0');
}

/** Draws until the returned function is called. */
export function runDemoScene(canvas: HTMLCanvasElement, facing: Facing): () => void {
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  if (!c) return () => {};
  let raf = 0;
  const loop = (now: number) => {
    if (facing === 'user') friends(c, now / 1000);
    else beach(c, now / 1000);
    raf = requestAnimationFrame(loop);
  };
  loop(performance.now());
  return () => cancelAnimationFrame(raf);
}
