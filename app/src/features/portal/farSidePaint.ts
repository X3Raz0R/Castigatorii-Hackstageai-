/**
 * Canvas painters for FarSideVisual.
 *
 * Everything that does not move is drawn once into offscreen canvases; a
 * frame is then a handful of `drawImage` calls plus a few dozen primitives,
 * which stays cheap on a mid-range phone at 30 fps.
 */
import type { Building, FestivalScene, LightPattern, Skyline, SkylineLayer } from './skyline';

const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;

export interface Painter {
  /** Draws the frame for `t` seconds of running time. */
  draw(ctx: Ctx, t: number): void;
}

const hsl = (h: number, s: number, l: number, a = 1): string =>
  `hsla(${((h % 360) + 360) % 360}, ${s}%, ${l}%, ${a})`;

function layerCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx } | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx } : null;
}

function dot(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

// ─────────────────────────────── city ───────────────────────────────

function buildingShape(ctx: Ctx, b: Building, W: number, H: number): void {
  const x = b.x * W;
  const w = b.w * W;
  const top = H - b.h * H;
  const cap = b.cap * H;
  ctx.beginPath();
  // +1 px wide so neighbours never leave a hairline of sky between them.
  ctx.rect(x, top, w + 1, H - top);
  switch (b.roof) {
    case 'flat':
      break;
    case 'step':
      ctx.rect(x + w * 0.2, top - cap, w * 0.6, cap + 1);
      break;
    case 'spire':
      ctx.moveTo(x + w * 0.28, top + 1);
      ctx.lineTo(x + w / 2, top - cap);
      ctx.lineTo(x + w * 0.72, top + 1);
      ctx.closePath();
      break;
    case 'slant':
      ctx.moveTo(x, top + 1);
      ctx.lineTo(x + w, top - cap);
      ctx.lineTo(x + w, top + 1);
      ctx.closePath();
      break;
    case 'dome':
      ctx.moveTo(x + w * 0.15, top + 1);
      ctx.ellipse(x + w / 2, top + 1, w * 0.35, cap, 0, Math.PI, TAU);
      ctx.closePath();
      break;
    case 'antenna': {
      const mast = Math.max(1.5, W * 0.004);
      ctx.rect(x + w / 2 - mast / 2, top - cap, mast, cap + 1);
      break;
    }
  }
  ctx.fill();
}

function windows(ctx: Ctx, b: Building, W: number, H: number, colors: readonly string[]): void {
  if (b.cols === 0 || b.rows === 0) return;
  const padX = b.w * W * 0.14;
  const cellW = (b.w * W - padX * 2) / b.cols;
  const cellH = (b.h * H * 0.94) / b.rows;
  if (cellW < 1.5 || cellH < 1.5) return;
  const x0 = b.x * W + padX;
  const y0 = H - b.h * H + cellH * 0.45;
  const w = Math.max(1, cellW * 0.56);
  const h = Math.max(1, cellH * 0.44);
  for (let row = 0; row < b.rows; row++) {
    for (let col = 0; col < b.cols; col++) {
      const kind = b.lit[row * b.cols + col];
      if (!kind) continue;
      ctx.fillStyle = colors[kind];
      ctx.fillRect(x0 + col * cellW + (cellW - w) / 2, y0 + row * cellH, w, h);
    }
  }
}

function citySky(scene: Skyline, accentHue: number, W: number, H: number): HTMLCanvasElement | null {
  const made = layerCanvas(W, H);
  if (!made) return null;
  const { canvas, ctx } = made;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, hsl(scene.skyHue, 55, 5));
  sky.addColorStop(0.5, hsl(scene.skyHue, 50, 11));
  sky.addColorStop(0.84, hsl(scene.skyHue, 46, 19));
  sky.addColorStop(1, hsl(accentHue, 62, 26));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // City glow on the horizon, tinted with the gate colour.
  const glow = ctx.createRadialGradient(W / 2, H, 0, W / 2, H, W * 0.75);
  glow.addColorStop(0, hsl(accentHue, 85, 55, 0.38));
  glow.addColorStop(1, hsl(accentHue, 85, 55, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#fff';
  for (const s of scene.stars) {
    ctx.globalAlpha = 0.35 + 0.5 * ((s.phase / TAU) % 1);
    dot(ctx, s.x * W, s.y * H, Math.max(0.5, s.r * W));
  }
  ctx.globalAlpha = 1;

  const mx = scene.moon.x * W;
  const my = scene.moon.y * H;
  const mr = scene.moon.r * W;
  const halo = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 3.2);
  halo.addColorStop(0, 'rgba(255, 244, 214, 0.26)');
  halo.addColorStop(1, 'rgba(255, 244, 214, 0)');
  ctx.fillStyle = halo;
  dot(ctx, mx, my, mr * 3.2);
  ctx.fillStyle = '#f6efdc';
  dot(ctx, mx, my, mr);
  // The unlit part of the disc, in sky colour: a different phase per city.
  ctx.fillStyle = hsl(scene.skyHue, 52, 8, 0.94);
  dot(ctx, mx + scene.moon.phase * mr * 1.1, my - mr * 0.12, mr * 0.96);
  return canvas;
}

function cityLayer(
  scene: Skyline,
  layer: SkylineLayer,
  index: number,
  accentHue: number,
  W: number,
  H: number,
): HTMLCanvasElement | null {
  const made = layerCanvas(layer.span * W, H);
  if (!made) return null;
  const { canvas, ctx } = made;
  // Far layers sit in haze: lighter and bluer; the nearest is almost black.
  const body = [hsl(scene.skyHue, 38, 15), hsl(scene.skyHue, 32, 9), hsl(scene.skyHue, 30, 4.5)];
  const glass = index === 1 ? 0.78 : 0.9;
  const colors = [
    '',
    hsl(scene.windowHue, 92, 66, glass),
    hsl(196, 80, 74, glass),
    hsl(accentHue, 96, 62, Math.min(1, glass + 0.1)),
  ];
  ctx.fillStyle = body[Math.min(index, body.length - 1)];
  for (const b of layer.buildings) buildingShape(ctx, b, W, H);
  for (const b of layer.buildings) windows(ctx, b, W, H, colors);
  return canvas;
}

export function cityPainter(scene: Skyline, accentHue: number, W: number, H: number): Painter {
  const sky = citySky(scene, accentHue, W, H);
  const layers = scene.layers.map((layer, i) => ({
    layer,
    tile: Math.round(layer.span * W),
    canvas: cityLayer(scene, layer, i, accentHue, W, H),
  }));
  const bright = scene.stars.filter((_, i) => i % 4 === 0);
  const beaconR = Math.max(1, W * 0.0045);
  // One aircraft crossing every 26 s; where and when depends on the city.
  const flight = (scene.seed % 1000) / 1000;

  return {
    draw(ctx, t) {
      ctx.globalAlpha = 1;
      if (sky) ctx.drawImage(sky, 0, 0);
      else {
        ctx.fillStyle = hsl(scene.skyHue, 50, 8);
        ctx.fillRect(0, 0, W, H);
      }

      ctx.fillStyle = '#fff';
      for (const s of bright) {
        ctx.globalAlpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 1.3 + s.phase));
        dot(ctx, s.x * W, s.y * H, Math.max(0.6, s.r * W * 1.5));
      }

      const leg = (t / 26 + flight) % 1;
      const px = (leg * 1.3 - 0.15) * W;
      const py = (0.1 + 0.1 * flight + leg * 0.04) * H;
      ctx.globalAlpha = Math.sin(t * 5) > 0.4 ? 1 : 0.25;
      ctx.fillStyle = '#ff5346';
      dot(ctx, px, py, Math.max(0.8, W * 0.003));
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#fff';
      dot(ctx, px - W * 0.008, py, Math.max(0.6, W * 0.002));
      ctx.globalAlpha = 1;

      for (const { layer, tile, canvas } of layers) {
        if (!canvas) continue;
        const off = (t * layer.speed * W) % tile;
        ctx.drawImage(canvas, -off, 0);
        if (tile - off < W) ctx.drawImage(canvas, tile - off, 0);

        for (const b of layer.buildings) {
          if (!b.beacon) continue;
          let bx = (b.x + b.w / 2) * W - off;
          if (bx < -8) bx += tile;
          if (bx > W + 8) continue;
          const by = H - (b.h + b.cap) * H;
          const on = Math.sin(t * 2.2 + b.x * 40) > 0.2;
          ctx.fillStyle = '#ff3b30';
          ctx.globalAlpha = on ? 0.28 : 0.05;
          dot(ctx, bx, by, beaconR * 3);
          ctx.globalAlpha = on ? 1 : 0.2;
          dot(ctx, bx, by, beaconR);
        }
        ctx.globalAlpha = 1;
      }

      // Street-level haze in the gate colour ties the scene to its ring.
      const haze = ctx.createLinearGradient(0, H * 0.8, 0, H);
      haze.addColorStop(0, hsl(accentHue, 85, 50, 0));
      haze.addColorStop(1, hsl(accentHue, 85, 50, 0.3));
      ctx.fillStyle = haze;
      ctx.fillRect(0, H * 0.8, W, H * 0.2);
    },
  };
}

// ───────────────────────────── festival ─────────────────────────────

function festivalBack(scene: FestivalScene, accentHue: number, W: number, H: number): HTMLCanvasElement | null {
  const made = layerCanvas(W, H);
  if (!made) return null;
  const { canvas, ctx } = made;
  const ground = scene.horizon * H;
  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, hsl(232, 50, 4));
  sky.addColorStop(0.7, hsl(244, 46, 10));
  sky.addColorStop(1, hsl(accentHue, 60, 22));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, ground, 0, W / 2, ground, W * 0.7);
  glow.addColorStop(0, hsl(accentHue, 90, 58, 0.42));
  glow.addColorStop(1, hsl(accentHue, 90, 58, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, ground);

  ctx.fillStyle = '#fff';
  for (const s of scene.stars) {
    ctx.globalAlpha = 0.3 + 0.5 * ((s.phase / TAU) % 1);
    dot(ctx, s.x * W, s.y * H, Math.max(0.5, s.r * W));
  }
  ctx.globalAlpha = 1;
  return canvas;
}

function festivalFront(scene: FestivalScene, accentHue: number, W: number, H: number): HTMLCanvasElement | null {
  const made = layerCanvas(W, H);
  if (!made) return null;
  const { canvas, ctx } = made;
  const ground = scene.horizon * H;

  // Lit field behind the crowd.
  const field = ctx.createLinearGradient(0, ground, 0, H);
  field.addColorStop(0, hsl(accentHue, 55, 15));
  field.addColorStop(0.5, hsl(accentHue, 35, 7));
  field.addColorStop(1, '#050507');
  ctx.fillStyle = field;
  ctx.fillRect(0, ground, W, H - ground);

  ctx.fillStyle = '#08080b';
  ctx.strokeStyle = hsl(accentHue, 90, 66, 0.5);
  ctx.lineWidth = Math.max(1, W * 0.004);
  ctx.lineJoin = 'round';
  for (const tent of scene.tents) {
    const x = tent.x * W;
    const w = tent.w * W;
    const h = tent.h * H;
    ctx.beginPath();
    if (tent.kind === 'peak') {
      ctx.moveTo(x, ground);
      ctx.lineTo(x + w / 2, ground - h);
      ctx.lineTo(x + w, ground);
    } else if (tent.kind === 'arch') {
      ctx.moveTo(x, ground);
      ctx.ellipse(x + w / 2, ground, w / 2, h, 0, Math.PI, TAU);
    } else {
      // Truss tower: the lights hang from these.
      ctx.rect(x, ground - h, w, h);
    }
    ctx.fill();
    // Rim light from the stage glow.
    ctx.stroke();
  }

  // Crowd: heads over one dark mass, closest to the viewer.
  ctx.fillStyle = '#020203';
  const n = scene.crowd.length;
  const head = (W / n) * 0.62;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = 0; i < n; i++) {
    const cx = ((i + 0.5) / n) * W;
    const top = H - scene.crowd[i] * H;
    ctx.lineTo(cx - head, top + head);
    ctx.arc(cx, top, head, Math.PI, TAU);
    ctx.lineTo(cx + head, top + head);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  return canvas;
}

export function festivalPainter(scene: FestivalScene, accentHue: number, W: number, H: number): Painter {
  const back = festivalBack(scene, accentHue, W, H);
  const front = festivalFront(scene, accentHue, W, H);
  const ground = scene.horizon * H;
  const reach = Math.hypot(W, H);

  return {
    draw(ctx, t) {
      ctx.globalAlpha = 1;
      if (back) ctx.drawImage(back, 0, 0);
      else {
        ctx.fillStyle = '#06060c';
        ctx.fillRect(0, 0, W, H);
      }

      ctx.globalCompositeOperation = 'lighter';
      for (const b of scene.beams) {
        const a = b.angle + b.swing * Math.sin(t * b.speed + b.phase);
        const x = b.x * W;
        // Angle is measured from straight up.
        const ex = x + Math.sin(a) * reach;
        const ey = ground - Math.cos(a) * reach;
        const lx = x + Math.sin(a - b.spread) * reach;
        const ly = ground - Math.cos(a - b.spread) * reach;
        const rx = x + Math.sin(a + b.spread) * reach;
        const ry = ground - Math.cos(a + b.spread) * reach;
        const light = ctx.createLinearGradient(x, ground, x + (ex - x) * 0.7, ground + (ey - ground) * 0.7);
        light.addColorStop(0, hsl(accentHue + b.hueShift, 96, 68, 0.5));
        light.addColorStop(1, hsl(accentHue + b.hueShift, 96, 68, 0));
        ctx.fillStyle = light;
        ctx.beginPath();
        ctx.moveTo(x, ground);
        ctx.lineTo(lx, ly);
        ctx.lineTo(rx, ry);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';

      const wheel = scene.wheel;
      if (wheel) {
        const cx = wheel.x * W;
        const r = wheel.r * W;
        const cy = ground - r * 1.08;
        const turn = t * wheel.speed;
        ctx.strokeStyle = '#0a0a0e';
        ctx.lineWidth = Math.max(1, W * 0.006);
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.5, ground);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + r * 0.5, ground);
        ctx.stroke();
        ctx.lineWidth = Math.max(1, W * 0.004);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        for (let i = 0; i < wheel.spokes; i++) {
          const a = turn + (i / wheel.spokes) * TAU;
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        ctx.stroke();
        ctx.fillStyle = hsl(accentHue, 95, 70, 0.95);
        for (let i = 0; i < wheel.spokes; i++) {
          const a = turn + (i / wheel.spokes) * TAU;
          dot(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.max(1, W * 0.006));
        }
      }

      if (front) ctx.drawImage(front, 0, 0);

      // Phones in the air.
      ctx.fillStyle = '#fff4d6';
      const pr = Math.max(0.8, W * 0.004);
      for (const light of scene.lights) {
        ctx.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.7 + light.phase));
        dot(ctx, light.x * W, H - light.y * H + Math.sin(t * 0.9 + light.phase) * H * 0.006, pr);
      }
      ctx.globalAlpha = 1;
    },
  };
}

// ────────────────────────────── pattern ─────────────────────────────

function orbSprite(hue: number): HTMLCanvasElement | null {
  const size = 96;
  const made = layerCanvas(size, size);
  if (!made) return null;
  const { canvas, ctx } = made;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, hsl(hue, 95, 72, 0.9));
  g.addColorStop(0.4, hsl(hue, 95, 58, 0.34));
  g.addColorStop(1, hsl(hue, 95, 50, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function patternBack(hue: number, W: number, H: number): HTMLCanvasElement | null {
  const made = layerCanvas(W, H);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, W, H);
  const R = Math.min(W, H) / 2;
  const glow = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, R * 1.15);
  glow.addColorStop(0, hsl(hue, 85, 30, 0.95));
  glow.addColorStop(0.55, hsl(hue, 80, 14, 0.6));
  glow.addColorStop(1, hsl(hue, 80, 8, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  return canvas;
}

export function patternPainter(pattern: LightPattern, hue: number, W: number, H: number): Painter {
  const back = patternBack(hue, W, H);
  const sprites = new Map<number, HTMLCanvasElement | null>();
  for (const orb of pattern.orbs) {
    if (!sprites.has(orb.hueShift)) sprites.set(orb.hueShift, orbSprite(hue + orb.hueShift));
  }
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) / 2;
  const step = TAU / pattern.symmetry;

  return {
    draw(ctx, t) {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (back) ctx.drawImage(back, 0, 0);
      else {
        ctx.fillStyle = '#050507';
        ctx.fillRect(0, 0, W, H);
      }

      ctx.globalCompositeOperation = 'lighter';

      for (const beam of pattern.beams) {
        const a = beam.angle + t * beam.speed;
        ctx.fillStyle = hsl(hue, 90, 70, beam.alpha);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, R * 1.5, a - beam.spread / 2, a + beam.spread / 2);
        ctx.closePath();
        ctx.fill();
      }

      pattern.orbs.forEach((orb, i) => {
        const sprite = sprites.get(orb.hueShift);
        if (!sprite) return;
        const a = orb.angle + t * orb.speed;
        const d = orb.orbit * R * (1 + orb.wobble * Math.sin(t * 0.7 + i));
        const size = orb.size * R * 2;
        ctx.globalAlpha = orb.alpha * (0.75 + 0.25 * Math.sin(t * 0.9 + i * 1.7));
        ctx.drawImage(sprite, cx + Math.cos(a) * d - size / 2, cy + Math.sin(a) * d - size / 2, size, size);
      });

      ctx.lineCap = 'round';
      for (const arc of pattern.arcs) {
        const r = arc.radius * R;
        const a0 = arc.start + t * arc.speed;
        ctx.globalAlpha = arc.alpha;
        ctx.strokeStyle = hsl(hue + arc.hueShift, 96, 64);
        ctx.lineWidth = Math.max(1, arc.width * R);
        ctx.beginPath();
        for (let k = 0; k < pattern.symmetry; k++) {
          const a = a0 + k * step;
          ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          ctx.arc(cx, cy, r, a, a + arc.sweep);
        }
        ctx.stroke();
      }

      // Breathing core.
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 1.1);
      ctx.fillStyle = hsl(hue, 96, 74);
      dot(ctx, cx, cy, R * 0.05);

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    },
  };
}
