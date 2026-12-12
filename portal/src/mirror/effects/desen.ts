/** The picture as a printed comic: flat tones, dots in the shades, ink lines, and a burst with a word beside a raised hand. */
import { CanvasTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import { MAX_PEOPLE } from '../people.ts';
import type { Person } from '../people.ts';
import type { Effect, Inputs, Shot } from './pass.ts';
import { Pass } from './pass.ts';

/** All colours below and in the targets are square roots of light: steps look even to the eye. */
const EYE = 'const vec3 EYE = vec3(0.3, 0.59, 0.11);';

/** One dot: r what makes the people middle bright, g how bright the room behind them then is, b whether that is bright enough for dark lines. */
const level = /* glsl */ `
  uniform sampler2D lens, fine, was; uniform float keep;
  ${EYE}
  void main() {
    vec2 one = vec2(0.0), room = vec2(0.0);
    for (int i = 0; i < 90; i++) {
      float r = sqrt((float(i) + 0.5) / 90.0) * 0.48, a = float(i) * 2.39996;
      vec2 uv = 0.5 + vec2(cos(a), sin(a)) * r;
      float l = sqrt(max(dot(texture2D(lens, uv).rgb, EYE), 0.0)), m = smoothstep(0.3, 0.7, texture2D(fine, 1.0 - uv).a);
      one += vec2(min(l, 0.9), 1.0) * (0.04 + m);
      room += vec2(min(l, 0.9), 1.0) * (1.02 - m);
    }
    float gain = clamp(0.55 / max(one.x / one.y, 0.01), 1.0, 2.3);
    vec4 old = texture2D(was, vec2(0.5));
    // Two heights: a room about as bright as the people must not change its lines again and again.
    float g = room.x / room.y * gain, dark = step(old.b > 0.5 ? 0.54 : 0.64, g);
    gl_FragColor = mix(vec4(gain, g, dark, 1.0), old, keep);
  }
`;

/** Colours run together up to the edges, and noise up to what moves. Brightness in alpha. */
const calm = /* glsl */ `
  uniform sampler2D lens, level, was; uniform float keep; varying vec2 vUv;
  ${EYE}
  void main() {
    vec3 here = sqrt(max(texture2D(lens, vUv).rgb, 0.0)), sum = here;
    float all = 1.0, gain = texture2D(level, vec2(0.5)).r;
    for (int i = 0; i < 12; i++) {
      float r = sqrt((float(i) + 0.6) / 12.0), a = float(i) * 2.39996;
      vec3 c = sqrt(max(texture2D(lens, vUv + vec2(cos(a), sin(a)) * r * 0.0075).rgb, 0.0)), d = (c - here) * gain;
      float w = exp(-dot(d, d) * 38.0 - r * r * 0.8);
      sum += c * w;
      all += w;
    }
    vec3 c = min(sum / all * gain, 1.3);
    vec4 old = texture2D(was, vUv);
    vec3 d = abs(c - old.rgb);
    c = mix(c, old.rgb, keep * (1.0 - smoothstep(0.05, 0.16, max(d.r, max(d.g, d.b)))));
    gl_FragColor = vec4(c, dot(c, EYE));
  }
`;

/** Brightness blurred a little (r) and more (g), one direction at a time: their difference is where a pen would go. */
const blur = (read: string): string => /* glsl */ `
  uniform sampler2D from; uniform vec2 dir; varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    for (int i = -5; i <= 5; i++) {
      float x = float(i);
      vec2 w = exp(-x * x / vec2(2.0, 11.5));
      sum += vec4(texture2D(from, vUv + dir * x).${read} * w, w);
    }
    gl_FragColor = vec4(sum.xy / sum.zw, 0.0, 1.0);
  }
`;

/** The cut-out, turned into the mirror's space and calmed over time; b is not hair but a lost face or body. */
const people = /* glsl */ `
  uniform sampler2D fine, was; uniform float keep; uniform vec3 heads[${MAX_PEOPLE}]; uniform vec4 chests[${MAX_PEOPLE}], sides[${MAX_PEOPLE}]; varying vec2 vUv;
  void main() {
    vec2 uv = 1.0 - vUv; vec4 m = texture2D(fine, uv) * 0.2;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7854;
      m += texture2D(fine, uv + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 0.0045 : 0.009)) * 0.1;
    }
    // A face the cut-out has lost would be printed as a piece of wall: there the known head (b) stands in for it.
    float face = 0.0, body = 0.0; vec2 p = vUv * 2.0 - 1.0;
    for (int i = 0; i < ${MAX_PEOPLE}; i++) {
      vec4 chest = chests[i], side = sides[i];
      // Across and down the chest, 1 at its rim; each half for itself, somebody in front may hide the other.
      vec2 q = p - chest.xy; q = vec2(dot(q, side.xy), dot(q, side.zw));
      float off = pow(pow(abs(q.x), 3.0) + pow(abs(q.y), 3.0), 0.3333);
      if (chest.w > 0.0 && off < 1.2) {
        vec2 to = side.xy / max(dot(side.xy, side.xy), 1e-4) * 0.55, up = side.zw / max(dot(side.zw, side.zw), 1e-4) * 0.4;
        // The worse of two places: a hand or a head in front of one says nothing about the body.
        float a = min(texture2D(fine, 0.5 - (chest.xy - to - up) * 0.5).a, texture2D(fine, 0.5 - (chest.xy - to + up * 0.5) * 0.5).a);
        float b = min(texture2D(fine, 0.5 - (chest.xy + to - up) * 0.5).a, texture2D(fine, 0.5 - (chest.xy + to + up * 0.5) * 0.5).a);
        body = max(body, smoothstep(1.15, 0.75, off) * smoothstep(0.7, 0.45, mix(a, b, smoothstep(-0.4, 0.4, q.x))));
      }
      vec3 h = heads[i];
      float near_ = length((p - h.xy) / (vec2(0.82, 1.0) * max(h.z, 1e-3)));
      if (near_ >= 1.3) continue;
      vec2 at = 0.5 - h.xy * 0.5; float o = h.z * 0.2;
      float seen = (texture2D(fine, at).a + texture2D(fine, at + vec2(o, 0.0)).a + texture2D(fine, at - vec2(o, 0.0)).a + texture2D(fine, at + vec2(0.0, o)).a + texture2D(fine, at - vec2(0.0, o)).a) * 0.2;
      face = max(face, smoothstep(1.25, 0.75, near_) * smoothstep(0.7, 0.45, seen));
    }
    vec4 old = texture2D(was, vUv), d = abs(m - old);
    m = mix(m, old, keep * (1.0 - smoothstep(0.25, 0.6, d)));
    // Only after a while: somebody quick is for a moment not where his head was last seen.
    m.b = min(max(face, body), old.b + (1.0 - keep) * 0.25);
    m.g = max(m.g, min(face, m.b));
    gl_FragColor = m;
  }
`;

/** How far inside a person (r, mirror units), skin (g), how sure the edge is (b), a face or body the cut-out has lost (a). */
const edge = /* glsl */ `
  uniform sampler2D people; varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0); vec2 climb = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y); vec4 m = texture2D(people, vUv + o * 0.0052);
      float w = (2.0 - abs(o.x)) * (2.0 - abs(o.y)) / 16.0;
      sum += m * w;
      climb += o * w * m.a;
    }
    float steep = length(climb) * 2.0 / 0.0104;
    gl_FragColor = vec4(clamp((sum.a - 0.47) / max(steep, 2.0), -0.08, 0.08), sum.g, smoothstep(2.5, 6.0, steep) * smoothstep(0.35, 0.1, sum.b), sum.b);
  }
`;

const BURSTS = 3;

const page = /* glsl */ `
  #define BURSTS ${BURSTS}
  uniform sampler2D lens, calm, level, lines, people, words;
  uniform float line, split, size, beat; uniform vec3 center; uniform vec4 bursts[BURSTS], mouths[${MAX_PEOPLE}]; uniform float word[BURSTS];
  varying vec2 vUv;
  ${EYE}
  const vec3 INK = vec3(0.085, 0.06, 0.15), PAPER = vec3(0.975, 0.93, 0.845);
  const vec3 NIGHT = vec3(0.25, 0.17, 0.5), ROSE = vec3(0.93, 0.36, 0.45), SUN = vec3(1.0, 0.8, 0.3);
  float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; return fract(p * (p + p)); }
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  /** 0..1 over a turned grid: cut at a height it gives dots, a chessboard, then holes. */
  float screen(vec2 p, float turn, float cell) {
    vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p * 6.2832 / cell;
    return 0.5 + 0.25 * (cos(q.x) + cos(q.y));
  }
  /** Flat tones with a band of dots from one to the next: 0 the darker one, 1 the lighter. */
  float print(float t, float dots, float flat_) {
    float k = clamp((fract(t) - flat_) / (1.0 - 2.0 * flat_), -0.2, 1.2);
    return smoothstep(-0.11, 0.11, k * 1.1 - 0.05 - dots);
  }
  vec3 room(float i) { return i < 0.5 ? NIGHT * 0.62 : i < 1.5 ? NIGHT : i < 2.5 ? ROSE : i < 3.5 ? SUN : PAPER; }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    vec4 real = texture2D(lens, vUv);
    float show = smoothstep(line - 0.008, line + 0.008, p.y) * smoothstep(split + 0.002, split + 0.006, p.x);
    if (show <= 0.0) { gl_FragColor = real; return; }
    vec4 c = texture2D(calm, vUv), m = texture2D(people, vUv);
    vec2 g = texture2D(lines, vUv).rg, lit = texture2D(level, vec2(0.5)).gb;
    float pixel = 2.0 / size;
    float inside = m.r;
    float dots = screen(p, 0.42, 0.0235);
    // A lost face or body comes back without an edge of its own: it dissolves into the room in dots.
    float lost = smoothstep(-0.1, 0.1, m.a * 1.3 - 0.15 - dots);
    float one = max(smoothstep(-pixel, pixel, inside), lost), skin = smoothstep(0.35, 0.65, m.g) * one;

    // The room: its own light in four printed colours, and lines that run towards the people.
    float l = clamp(c.a * clamp(0.46 / max(lit.x, 0.05), 0.75, 1.7), 0.0, 1.0);
    float t = clamp(l * 4.3 - 0.35, 0.0, 3.999);
    vec3 far_ = mix(room(floor(t)), room(floor(t) + 1.0), print(t, dots, 0.22));
    far_ = mix(far_, clamp(c.rgb / max(c.a, 0.08) * dot(far_, EYE), 0.0, 1.0), 0.3);
    vec2 d = p - center.xy;
    float r = length(d), u = atan(d.y, d.x) * 13.369 + 42.0, id = floor(u);
    float start = center.z + h11(id + 7.0) * 0.5 + h11(id + beat * 19.0) * 0.07;
    float wide = clamp((r - start) * 0.75, 0.0, 0.5) * (0.35 + 0.65 * h11(id + 31.0)) * step(0.3, h11(id + 3.0));
    float soft = 13.369 * pixel / max(r, 0.1);
    float ray = smoothstep(soft, -soft, abs(fract(u) - 0.5) - wide) * smoothstep(0.0, 0.05, r - start);
    // They go before they come back in the other colour; and none over somebody half lost.
    ray *= smoothstep(0.0, 0.5, abs(lit.y * 2.0 - 1.0)) * smoothstep(0.35, 0.05, m.a);
    vec3 fast = lit.y > 0.5 ? NIGHT : SUN;
    float pen = smoothstep(0.026, 0.05, g.g - g.r) * 0.8;
    far_ = mix(far_, INK, pen);
    far_ = mix(far_, fast, ray * 0.92);

    // The people: their own colours in flat tones; skin in fewer and lighter ones.
    vec3 hue = c.rgb / max(c.a, 0.06);
    hue = max(mix(vec3(1.0), hue, mix(1.22, 0.8, skin) * smoothstep(0.03, 0.2, c.a)), 0.0);
    t = clamp(c.a * 4.2, 0.0, 3.999);
    float at = floor(t) + print(t, dots, 0.26);
    vec3 cloth = hue * mix(0.16, 1.0, at * 0.25);
    float s = clamp(pow(c.a, 0.8) * 3.2, 0.55, 2.999);
    float face = floor(s) + print(s, screen(p, 0.42, 0.018), 0.22);
    vec3 body = min(hue, 1.6) * mix(0.42, 0.95, face / 3.0);
    vec3 near_ = min(mix(cloth, body, skin), 1.0);
    near_ = mix(near_, INK, smoothstep(0.185, 0.15, g.r) * (1.0 - skin));
    // On skin only what is really dark (eyes, brows, lips) is inked: not wrinkles, nor the gaps between teeth.
    // Round a mouth nothing is: a black corner there looks like a missing tooth.
    float mouth = 0.0;
    if (skin > 0.0) for (int i = 0; i < ${MAX_PEOPLE}; i++) {
      vec4 k = mouths[i]; vec2 q = p - k.xy;
      q = vec2(dot(q, k.zw) / 1.15, dot(q, vec2(-k.w, k.z)) / 0.7);
      mouth = max(mouth, smoothstep(1.2, 0.85, length(q)) * step(0.01, dot(k.zw, k.zw)));
    }
    float press = (g.g - g.r) * mix(1.0, max(smoothstep(0.84, 0.6, g.r), mouth * 0.75), skin), from = mix(0.014, 0.032, skin);
    vec3 lip = min(hue, 1.6) * vec3(0.5, 0.36, 0.36);
    near_ = mix(near_, mix(mix(INK, lip, mouth * skin), body * 0.6, skin * smoothstep(0.1, 0.07, press)), smoothstep(from, from + 0.02, press));

    // Round everybody a paper edge, then a pen line: it also hides where the cut-out is unsure.
    far_ = mix(far_, PAPER, smoothstep(-0.034, -0.034 + pixel * 2.0, inside) * m.b);
    vec3 col = mix(far_, near_, one);
    float pen_ = 0.0075 + 0.004 * sin(p.x * 9.0 + p.y * 13.0);
    col = mix(col, INK, smoothstep(pen_, pen_ - pixel * 2.0, abs(inside + 0.003)) * m.b);

    for (int i = 0; i < BURSTS; i++) {
      vec4 b = bursts[i];
      if (b.z <= 0.01) continue;
      vec2 q = p - b.xy;
      q = vec2(q.x * cos(b.w) + q.y * sin(b.w), q.y * cos(b.w) - q.x * sin(b.w)) / vec2(b.z * 1.3333, b.z);
      if (max(abs(q.x), abs(q.y)) >= 1.0) continue;
      float step_ = pixel * 0.5 / b.z;
      vec4 w = textureGrad(words, vec2((word[i] + q.x * 0.5 + 0.5) / float(BURSTS), q.y * 0.5 + 0.5), vec2(step_ / 4.0, 0.0), vec2(0.0, step_));
      col = mix(col, sqrt(w.rgb), w.a);
    }

    // Ink on paper: white is never whiter than the sheet, and the sheet has a tooth.
    col = min(col, 1.0) * mix(vec3(1.0), PAPER, 0.75);
    col *= 0.975 + 0.025 * h21(floor(p * 330.0)) + 0.012 * h21(floor(p * 120.0) + 7.0);
    // Alpha 0: the finish would blur the pen lines and lay video grain on what is print.
    gl_FragColor = mix(real, vec4(col * col, 0.0), show);
  }
`;

const FONT = "'Unbounded Variable', sans-serif";
const WORDS = ['WOW', 'HEI', 'UAU'];
/** Burst, its middle, letters. */
const DRESS = [
  ['#ffd23d', '#fff6dc', '#f0405f'],
  ['#f0405f', '#ffd23d', '#fff6dc'],
  ['#33c3d6', '#fff6dc', '#ffd23d'],
];
const INK = '#150f26';
const W = 640;
const H = 480;

function spikes(g: CanvasRenderingContext2D, seed: number, k: number): void {
  const n = 13;
  const rnd = (i: number): number => ((Math.sin((i % n) * 91.7 + seed * 37.3) * 43758.5) % 1 + 1) % 1;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = ((i + (rnd(i + n) - 0.5) * 0.35) / n) * Math.PI * 2 + seed;
    const r = (0.84 + 0.16 * rnd(i)) * k;
    const x = Math.cos(a) * 296 * r;
    const y = Math.sin(a) * 216 * r;
    if (i === 0) g.moveTo(x, y);
    else {
      const b = a - Math.PI / n;
      g.quadraticCurveTo(Math.cos(b) * 296 * 0.5 * k, Math.sin(b) * 216 * 0.5 * k, x, y);
    }
  }
  g.closePath();
}

function paint(canvas: HTMLCanvasElement): void {
  const g = canvas.getContext('2d')!;
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  WORDS.forEach((word, n) => {
    const [outer, inner, letters] = DRESS[n];
    g.save();
    g.translate(W * (n + 0.5), H / 2);
    g.fillStyle = g.strokeStyle = INK;
    g.lineWidth = 16;
    g.translate(9, 11);
    spikes(g, n + 1, 0.95);
    g.fill();
    g.stroke();
    g.translate(-13, -15);
    spikes(g, n + 1, 0.95);
    g.stroke();
    g.fillStyle = outer;
    g.fill();
    spikes(g, n + 1, 0.78);
    g.fillStyle = inner;
    g.fill();
    g.clip();
    g.fillStyle = outer;
    for (let row = 0; row < 13; row++)
      for (let x = -19; x < 20; x++) {
        g.beginPath();
        g.arc(x * 17 + (row % 2) * 8.5, 10 + row * 14, 1.5 + row * 0.75, 0, 7);
        g.fill();
      }
    g.restore();

    g.save();
    g.translate(W * (n + 0.5) - 3, H / 2 + 2);
    g.transform(1, -0.1, -0.12, 1, 0, 0);
    g.font = `900 100px ${FONT}`;
    const size = Math.min(150, (100 * 400) / g.measureText(word).width);
    g.font = `900 ${size}px ${FONT}`;
    const widths = [...word].map((c) => g.measureText(c).width);
    let x = -widths.reduce((a, b) => a + b, 0) / 2;
    const each = (draw: (c: string) => void): void => {
      let left = x;
      [...word].forEach((c, i) => {
        g.save();
        g.translate(left + widths[i] / 2, [6, -8, 4][i]);
        g.rotate([-0.07, 0.03, 0.08][i]);
        g.scale(1, [1.12, 1.28, 1.16][i]);
        draw(c);
        g.restore();
        left += widths[i];
      });
    };
    g.strokeStyle = g.fillStyle = INK;
    g.lineWidth = 24;
    for (let k = 0; k <= 10; k += 2) each((c) => g.strokeText(c, k, k));
    g.fillStyle = letters;
    each((c) => g.fillText(c, 0, 0));
    g.restore();
  });
}

interface Burst {
  /** Whose hand, -1: free. */
  key: number;
  on: boolean;
  x: number;
  y: number;
  /** Where it stands, seen from the hand. */
  dx: number;
  dy: number;
  grown: number;
  speed: number;
  r: number;
  lean: number;
  word: number;
}

/** Places beside a hand to try, in burst sizes; x away from the head. */
const PLACES = [
  [1.25, 0.75],
  [0.3, 1.35],
  [1.6, -0.2],
  [-1.1, 1.2],
  [1.2, -1.2],
  [0, 1.9],
  [2.2, 0.8],
];

/** From a head to a burst, with the burst's own wide shape taken as round. */
const away = (x: number, y: number, p: Person): number => Math.hypot((x - p.head.x) / 1.17, (y - p.head.y) / 0.9);
/** Hair counts as face. */
const room = (b: Burst, p: Person): number => p.head.r * 1.1 + b.r;

class Bursts {
  readonly all: Burst[] = Array.from({ length: BURSTS }, () => ({ key: -1, on: false, x: 0, y: 0, dx: 0, dy: 0, grown: 0, speed: 0, r: 0.2, lean: 0, word: 0 }));
  private next = 0;

  clear(): void {
    for (const b of this.all) {
      b.key = -1;
      b.grown = b.speed = 0;
    }
  }

  /** How bad a burst would be here: over faces, over other bursts, over the edge of the portal. */
  private bad(x: number, y: number, me: Burst, list: readonly Person[]): number {
    const r = me.r;
    let sum = Math.max(0, Math.hypot(x, y) + r - 0.95) * 2.5;
    for (const p of list) sum += Math.max(0, room(me, p) - away(x, y, p)) * 4;
    for (const b of this.all) if (b !== me && b.key >= 0) sum += Math.max(0, (r + b.r) * 1.05 - Math.hypot(x - b.x, y - b.y)) * 2;
    return sum;
  }

  private says(me: Burst): boolean {
    for (const b of this.all) if (b !== me && b.key >= 0 && b.word === me.word) return true;
    return false;
  }

  update(list: readonly Person[], dt: number): void {
    const s = Math.min(dt, 0.05);
    for (const b of this.all) b.on = false;
    for (const p of list) {
      // Somebody passing far behind.
      if (p.head.r < 0.08) continue;
      for (let i = 0; i < 2; i++) {
        const h = p.hands[i];
        // One word each, when there are several people.
        if (!h.up || (i === 1 && list.length > 1 && p.hands[0].up)) continue;
        const key = p.slot * 2 + i;
        let b: Burst | null = null;
        for (const o of this.all) if (o.key === key) b = o;
        if (!b) {
          for (const o of this.all) if (o.key < 0) b = o;
          if (!b) continue;
          b.key = key;
          do b.word = this.next++ % WORDS.length;
          while (this.says(b));
          b.r = Math.min(list.length > 1 ? 0.24 : 0.29, Math.max(0.2, p.head.r * 1.1));
          b.grown = b.speed = 0;
          b.dx = b.dy = 9;
          b.x = h.x;
          b.y = h.y;
        }
        // It stays where it is while that is a good place; else it moves to a better one.
        const now = this.bad(h.x + b.dx, h.y + b.dy, b, list);
        if (now > 0.12) {
          const out = h.x >= p.head.x ? 1 : -1;
          let best = now - 0.08;
          for (let n = 0; n < PLACES.length; n++) {
            const px = PLACES[n][0] * out * b.r;
            const py = PLACES[n][1] * b.r;
            const bad = this.bad(h.x + px, h.y + py, b, list) + 0.025 * n;
            if (bad >= best) continue;
            best = bad;
            b.dx = px;
            b.dy = py;
          }
          b.lean = b.dx > 0 ? -0.1 : 0.12;
        }
        let x = h.x + b.dx;
        let y = h.y + b.dy;
        for (const o of this.all) {
          if (o === b || o.key < 0) continue;
          const ax = x - o.x;
          const ay = y - o.y;
          const apart = Math.hypot(ax, ay) || 1;
          const need = (b.r + o.r) * 1.05;
          if (apart < need) {
            x += (ax / apart) * (need - apart);
            y += (ay / apart) * (need - apart);
          }
        }
        const far = Math.hypot(x, y);
        const most = 0.97 - b.r;
        if (far > most) {
          x *= most / far;
          y *= most / far;
        }
        b.on = true;
        const k = 1 - Math.exp(-s * 13);
        b.x += (x - b.x) * k;
        b.y += (y - b.y) * k;
      }
    }
    for (const b of this.all) {
      if (b.key < 0) continue;
      // Last, and where it is really seen: off the faces, also while it is on its way or shrinking.
      for (const p of list) {
        const far = away(b.x, b.y, p) || 1;
        const push = Math.max(1, room(b, p) / far);
        b.x = p.head.x + (b.x - p.head.x) * push;
        b.y = p.head.y + (b.y - p.head.y) * push;
      }
      // No free place: rather no word than one over a face.
      if (this.bad(b.x, b.y, b, list) > (b.grown > 0.5 ? 0.25 : 0.15)) b.on = false;
      b.speed += ((b.on ? 1 : -0.3) - b.grown) * (b.on ? 300 : 160) * s;
      b.speed *= Math.exp(-s * 15);
      b.grown = Math.min(1.25, b.grown + b.speed * s);
      if (!b.on && b.grown <= 0.02) b.key = -1;
    }
  }
}

const small = (size: number): WebGLRenderTarget => new WebGLRenderTarget(size, size, { type: HalfFloatType, depthBuffer: false });

/** Two pictures in turn: what is drawn now can read what was there before. */
class Memory {
  now: WebGLRenderTarget;
  private was: WebGLRenderTarget;
  constructor(size: number) {
    this.now = small(size);
    this.was = small(size);
  }
  draw(renderer: WebGLRenderer, pass: Pass, keep: number): void {
    const t = this.was;
    this.was = this.now;
    this.now = t;
    pass.uniforms.was.value = this.was.texture;
    pass.uniforms.keep.value = keep;
    pass.draw(renderer, t);
  }
}

const FINE = 512;

export function makeDesen(inputs: Inputs): Effect {
  const none = (): { value: null } => ({ value: null });
  const heads = Array.from({ length: MAX_PEOPLE }, () => new Vector3());
  /** Middle of the chest (w: is there one), and what makes 1 of its half width and half height. */
  const chests = Array.from({ length: MAX_PEOPLE }, () => new Vector4());
  const sides = Array.from({ length: MAX_PEOPLE }, () => new Vector4());
  const levelPass = new Pass(level, { lens: none(), fine: { value: inputs.fine }, was: none(), keep: { value: 0 } });
  const calmPass = new Pass(calm, { lens: none(), level: none(), was: none(), keep: { value: 0 } });
  const across = new Pass(blur('aa'), { from: none(), dir: { value: new Vector2(1 / FINE, 0) } });
  const along = new Pass(blur('rg'), { from: none(), dir: { value: new Vector2(0, 1 / FINE) } });
  const peoplePass = new Pass(people, { fine: { value: inputs.fine }, was: none(), keep: { value: 0 }, heads: { value: heads }, chests: { value: chests }, sides: { value: sides } });
  const edgePass = new Pass(edge, { people: none() });
  const canvas = document.createElement('canvas');
  canvas.width = W * WORDS.length;
  canvas.height = H;
  const words = new CanvasTexture(canvas);
  words.colorSpace = SRGBColorSpace;
  words.minFilter = LinearMipmapLinearFilter;
  words.magFilter = LinearFilter;
  words.anisotropy = 4;
  const spots = Array.from({ length: BURSTS }, () => new Vector4());
  /** Where each mouth is, and the way along it, 1 for half the eyes' distance. */
  const mouths = Array.from({ length: MAX_PEOPLE }, () => new Vector4());
  const center = { x: 0, y: -0.1, z: 0.6 };
  const u = {
    lens: none() as { value: Shot['lens'] | null },
    calm: none() as { value: Shot['lens'] | null },
    level: none() as { value: Shot['lens'] | null },
    lines: none() as { value: Shot['lens'] | null },
    people: none() as { value: Shot['lens'] | null },
    words: { value: words },
    line: { value: -2 },
    split: { value: -2 },
    size: { value: 1024 },
    beat: { value: 0 },
    center: { value: center },
    bursts: { value: spots },
    mouths: { value: mouths },
    word: { value: new Float32Array(BURSTS) },
  };
  const pagePass = new Pass(page, u);
  const bursts = new Bursts();
  let mine: { level: Memory; calm: Memory; people: Memory; edge: WebGLRenderTarget; wide: WebGLRenderTarget; lines: WebGLRenderTarget } | null = null;
  let ready = false;
  /** Nothing in the memories is worth keeping. */
  let fresh = true;

  const make = (): NonNullable<typeof mine> => {
    const load = document.fonts.load(`900 40px ${FONT}`, WORDS.join(''));
    void load.catch(() => {}).then(() => {
      paint(canvas);
      words.needsUpdate = true;
      ready = true;
    });
    return { level: new Memory(1), calm: new Memory(FINE), people: new Memory(256), edge: small(256), wide: small(FINE), lines: small(FINE) };
  };

  const draw = (renderer: WebGLRenderer, lens: Shot['lens'] | null, dt: number, out: WebGLRenderTarget): void => {
    mine ??= make();
    const keep = (hz: number): number => (fresh ? 0 : Math.exp(-dt * hz));
    levelPass.uniforms.lens.value = calmPass.uniforms.lens.value = u.lens.value = lens;
    mine.level.draw(renderer, levelPass, keep(1.6));
    u.level.value = calmPass.uniforms.level.value = mine.level.now.texture;
    mine.calm.draw(renderer, calmPass, keep(11));
    mine.people.draw(renderer, peoplePass, keep(16));
    edgePass.uniforms.people.value = mine.people.now.texture;
    edgePass.draw(renderer, mine.edge);
    across.uniforms.from.value = u.calm.value = mine.calm.now.texture;
    across.draw(renderer, mine.wide);
    along.uniforms.from.value = mine.wide.texture;
    along.draw(renderer, mine.lines);
    u.lines.value = mine.lines.texture;
    u.people.value = mine.edge.texture;
    pagePass.draw(renderer, out);
  };

  return {
    warm(renderer) {
      mine ??= make();
      draw(renderer, null, 0, mine.wide);
    },
    run(renderer, shot, out) {
      let x = 0;
      let y = 0;
      let n = 0;
      for (const p of shot.people) {
        x += p.head.x;
        y += p.head.y - p.head.r;
        n++;
      }
      // With nobody there the lines keep to the rim, and the room can be seen.
      const k = fresh ? 1 : 1 - Math.exp(-shot.dt * 4);
      center.x += ((n ? x / n : 0) * 0.8 - center.x) * k;
      center.y += ((n ? y / n : -0.1) * 0.8 - center.y) * k;
      center.z += ((n ? 0.38 : 0.62) - center.z) * k;
      for (let i = 0; i < MAX_PEOPLE; i++) {
        const p = shot.people[i];
        // From the side the middle of the head is not the middle of the face.
        if (p && p.missing <= 0 && Math.abs(p.head.yaw) < 0.7) heads[i].set(p.head.x, p.head.y, p.head.r);
        else heads[i].set(9, 9, 0);
        if (p && p.head.eyes > 0) {
          const { eyeX, eyeY, eyeR, roll } = p.head;
          const c = Math.cos(roll);
          const n = Math.sin(roll);
          const turned = Math.sin(p.head.yaw) * 0.35;
          mouths[i].set(eyeX + (n * 1.45 + c * turned) * eyeR, eyeY + (n * turned - c * 1.45) * eyeR, c / eyeR, n / eyeR);
        } else mouths[i].set(9, 9, 0, 0);
        chests[i].w = 0;
        if (!p || p.missing > 0) continue;
        const { top, side, down } = p;
        const tall = Math.hypot(down[0], down[1]);
        if (tall < 0.05) continue;
        chests[i].set(top[0] + down[0] * 0.47, top[1] + down[1] * 0.47, 0, 1);
        // Seen from the side the shoulders are a short line, the body is not.
        const line = Math.hypot(side[0], side[1]) || 1;
        const wide = Math.max(line * 1.06, p.head.r * 0.85) * line;
        const high = tall * tall * 0.52;
        sides[i].set(side[0] / wide, side[1] / wide, down[0] / high, down[1] / high);
      }
      if (ready) bursts.update(shot.people, shot.dt);
      u.beat.value = Math.floor(shot.t * 7) % 64;
      for (let i = 0; i < BURSTS; i++) {
        const b = bursts.all[i];
        const still = Math.floor(shot.t * 6 + i * 0.4) % 2 ? 0.025 : -0.025;
        spots[i].set(b.x, b.y, b.key < 0 ? 0 : Math.max(0, b.grown) * b.r, b.lean + still);
        u.word.value[i] = b.word;
      }
      u.line.value = shot.line;
      u.split.value = shot.split;
      u.size.value = shot.size;
      draw(renderer, shot.lens, shot.dt, out);
      fresh = false;
    },
    rest() {
      fresh = true;
      bursts.clear();
    },
  };
}
