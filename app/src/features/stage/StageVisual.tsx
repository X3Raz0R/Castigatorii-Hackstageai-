import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

export interface StageVisualProps {
  /** Stage colour (any CSS colour). */
  color: string;
  /** Makes each stage's crowd and light show different but stable. */
  seed: string;
  /** Freeze the animation (e.g. a real recording is covering it). */
  paused?: boolean;
}

const W = 640;
const H = 360;
const FRAME_MS = 1000 / 30;
const BPM = 128;

interface Head {
  x: number;
  y: number;
  r: number;
  phase: number;
  /** 0 = no arm up, otherwise the arm's lean in radians. */
  arm: number;
  /** Holding a lit phone. */
  phone: boolean;
}

interface Beam {
  x: number;
  speed: number;
  phase: number;
  spread: number;
  white: boolean;
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Any CSS colour to r,g,b — the canvas normalises it for us. */
function rgbOf(ctx: CanvasRenderingContext2D, color: string): [number, number, number] {
  ctx.fillStyle = '#ff5a2a';
  ctx.fillStyle = color;
  const hex = /^#([0-9a-f]{6})$/i.exec(String(ctx.fillStyle));
  if (!hex) return [255, 90, 42];
  const n = Number.parseInt(hex[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function buildScene(seed: string): { heads: Head[]; beams: Beam[] } {
  const rnd = mulberry(hashOf(seed));
  const heads: Head[] = [];
  // Three rows, far to near: the near row is larger and darker.
  const rows = [
    { y: H * 0.635, r: 5.5, step: 13 },
    { y: H * 0.75, r: 9, step: 21 },
    { y: H * 0.9, r: 15, step: 34 },
  ];
  for (const row of rows) {
    for (let x = -row.step / 2; x < W + row.step; x += row.step * (0.8 + rnd() * 0.4)) {
      const up = rnd() < 0.3;
      heads.push({
        x,
        y: row.y + (rnd() - 0.5) * row.r * 0.9,
        r: row.r * (0.85 + rnd() * 0.3),
        phase: rnd() * Math.PI * 2,
        arm: up ? (rnd() - 0.5) * 0.7 || 0.1 : 0,
        phone: up && rnd() < 0.45,
      });
    }
  }
  const beams: Beam[] = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    beams.push({
      x: W * (0.14 + (0.72 * i) / (count - 1)),
      speed: 0.35 + rnd() * 0.5,
      phase: rnd() * Math.PI * 2,
      spread: 0.05 + rnd() * 0.035,
      white: i % 3 === 1,
    });
  }
  return { heads, beams };
}

function draw(
  ctx: CanvasRenderingContext2D,
  t: number,
  rgb: [number, number, number],
  scene: { heads: Head[]; beams: Beam[] },
): void {
  const [r, g, b] = rgb;
  const c = (alpha: number): string => `rgba(${r},${g},${b},${alpha})`;
  const beat = (t * BPM) / 60;
  // 1 on the beat, decaying to 0 before the next one.
  const kick = Math.pow(1 - (beat % 1), 3);

  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#06060a';
  ctx.fillRect(0, 0, W, H);

  // Haze lit by the stage.
  const haze = ctx.createRadialGradient(W / 2, H * 0.36, 10, W / 2, H * 0.36, W * 0.62);
  haze.addColorStop(0, c(0.34 + kick * 0.12));
  haze.addColorStop(0.55, c(0.1));
  haze.addColorStop(1, c(0));
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, W, H);

  // LED wall with a slow equalizer and the arena's oval ring.
  const wallX = W * 0.29;
  const wallY = H * 0.17;
  const wallW = W * 0.42;
  const wallH = H * 0.27;
  ctx.fillStyle = c(0.5 + kick * 0.3);
  ctx.fillRect(wallX, wallY, wallW, wallH);
  const bars = 16;
  const barW = wallW / bars;
  ctx.fillStyle = 'rgba(5,5,10,0.5)';
  for (let i = 0; i < bars; i++) {
    const level = 0.5 + 0.5 * Math.sin(t * (1.6 + (i % 5) * 0.37) + i * 1.7);
    ctx.fillRect(wallX + i * barW + 1, wallY, barW - 2, wallH * (0.12 + 0.62 * level));
  }
  ctx.strokeStyle = `rgba(255,255,255,${0.55 + kick * 0.4})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(W / 2, wallY + wallH / 2, wallW * 0.2, wallH * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Side screens and the deck.
  ctx.fillStyle = c(0.26 + kick * 0.12);
  ctx.fillRect(W * 0.12, H * 0.22, W * 0.13, H * 0.19);
  ctx.fillRect(W * 0.75, H * 0.22, W * 0.13, H * 0.19);
  ctx.fillStyle = '#020204';
  ctx.fillRect(W * 0.08, wallY + wallH, W * 0.84, H * 0.07);
  ctx.fillRect(W * 0.1, H * 0.085, W * 0.8, 5);

  // Moving beams from the truss, added on top of each other like real light in haze.
  ctx.globalCompositeOperation = 'lighter';
  const trussY = H * 0.1;
  for (const beam of scene.beams) {
    const angle = Math.sin(t * beam.speed + beam.phase) * 0.62;
    const len = H * 1.05;
    const a1 = angle - beam.spread;
    const a2 = angle + beam.spread;
    const grad = ctx.createLinearGradient(beam.x, trussY, beam.x + Math.sin(angle) * len, trussY + Math.cos(angle) * len);
    const strength = 0.2 + kick * 0.16;
    grad.addColorStop(0, beam.white ? `rgba(255,255,255,${strength})` : c(strength + 0.1));
    grad.addColorStop(1, beam.white ? 'rgba(255,255,255,0)' : c(0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(beam.x - 2, trussY);
    ctx.lineTo(beam.x + 2, trussY);
    ctx.lineTo(beam.x + Math.sin(a2) * len, trussY + Math.cos(a2) * len);
    ctx.lineTo(beam.x + Math.sin(a1) * len, trussY + Math.cos(a1) * len);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.7 + kick * 0.3})`;
    ctx.beginPath();
    ctx.arc(beam.x, trussY, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // A short strobe every fourth bar.
  if (Math.floor(beat / 4) % 4 === 3 && beat % 1 < 0.12) {
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalCompositeOperation = 'source-over';

  // The crowd: silhouettes bouncing on the beat, some arms and phones up.
  for (const head of scene.heads) {
    const depth = head.r / 15;
    const bounce = Math.abs(Math.sin(beat * Math.PI + head.phase * 0.35)) * head.r * 0.42;
    const x = head.x + Math.sin(t * 0.7 + head.phase) * head.r * 0.18;
    const y = head.y - bounce;
    const shade = Math.round(16 - depth * 12);
    ctx.fillStyle = `rgb(${shade},${shade},${shade + 4})`;

    if (head.arm !== 0) {
      const reach = head.r * 2.7;
      const hx = x + Math.sin(head.arm) * reach;
      const hy = y - Math.cos(head.arm) * reach - bounce * 0.5;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = head.r * 0.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + head.r * 0.5, y + head.r);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      if (head.phone) {
        ctx.fillStyle = 'rgba(235,240,255,0.9)';
        ctx.fillRect(hx - head.r * 0.28, hy - head.r * 0.75, head.r * 0.56, head.r * 0.8);
        ctx.fillStyle = `rgb(${shade},${shade},${shade + 4})`;
      }
    }

    // Shoulders, then the head.
    ctx.beginPath();
    ctx.ellipse(x, y + head.r * 2.3, head.r * 1.7, head.r * 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, head.r, 0, Math.PI * 2);
    ctx.fill();
    // Rim light from the stage on the far rows.
    if (depth < 0.8) {
      ctx.strokeStyle = c(0.34 * (1 - depth) + kick * 0.1);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, head.r, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  }

  // Vignette, so overlays on top stay readable.
  const vignette = ctx.createLinearGradient(0, H * 0.55, 0, H);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
}

/**
 * An original, generated view from the crowd: LED wall, moving beams and
 * silhouettes in the stage colour. Stands in for the "Crowd cam" recording
 * until a real clip is dropped into public/povs/, so the viewer is never empty.
 */
export function StageVisual({ color, seed, paused = false }: StageVisualProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const still = paused || reduced === true;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !ctx) return;
    const rgb = rgbOf(ctx, color);
    const scene = buildScene(seed);
    // Start mid-show rather than at t = 0, where every beam points straight down.
    const offset = (hashOf(seed) % 600) / 10;

    if (still) {
      draw(ctx, offset, rgb, scene);
      return;
    }

    let frame = 0;
    let last = 0;
    const started = performance.now();
    const loop = (now: number): void => {
      frame = requestAnimationFrame(loop);
      // 30 fps is plenty for this and halves the battery cost; skip while in the background.
      if (now - last < FRAME_MS || document.hidden) return;
      last = now;
      draw(ctx, offset + (now - started) / 1000, rgb, scene);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [color, seed, still]);

  return <canvas ref={ref} width={W} height={H} aria-hidden="true" />;
}
