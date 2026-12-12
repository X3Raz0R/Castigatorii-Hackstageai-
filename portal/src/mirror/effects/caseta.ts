/** "Casetă video": the party as a nineties camcorder kept it. Faces get softer and warmer, never bent. */
import { CanvasTexture, HalfFloatType, LinearFilter, Vector2, Vector3, WebGLRenderTarget } from 'three';
import type { Texture } from 'three';
import { MAX_PEOPLE } from '../people.ts';
import type { Head } from '../people.ts';
import type { Effect, Inputs } from './pass.ts';
import { Pass } from './pass.ts';

const LOW = 256;
const GLOW = 96;
/** Size of one dot of the letters, in mirror units. */
const DOT = 0.0098;

/** Tape works on brightness and colour apart, in about this gamma. */
const tape = /* glsl */ `
  varying vec2 vUv;
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float streak(float x, float row) { float i = floor(x), f = x - i; return mix(h21(vec2(i, row)), h21(vec2(i + 1.0, row)), f * f * (3.0 - 2.0 * f)); }
  vec3 coded(vec3 c) { return sqrt(clamp(c, 0.0, 6.0)); }
  vec3 toYiq(vec3 c) { return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(0.596, -0.274, -0.322)), dot(c, vec3(0.211, -0.523, 0.312))); }
  vec3 toRgb(vec3 c) { return vec3(c.x + 0.956 * c.y + 0.621 * c.z, c.x - 0.272 * c.y - 0.647 * c.z, c.x - 1.106 * c.y + 1.703 * c.z); }
`;

/** The colour track: coarse, late (it trails to the right) and slow to change. Alpha: how much it shines. */
const colour = /* glsl */ `
  uniform sampler2D lens, before; uniform float keep, beat;
  ${tape}
  void main() {
    vec3 sum = vec3(0.0); float shine = 0.0, all = 0.0;
    for (int i = -2; i < 8; i++) {
      float x = float(i);
      float w = i < 0 ? 0.55 + 0.2 * x : 1.0 - x * 0.115;
      vec3 c = coded(texture2D(lens, vUv + vec2(-x * 0.0042, (i & 1) == 0 ? 0.0016 : -0.0016)).rgb);
      vec3 y = toYiq(c);
      sum += y * w; all += w;
      shine += smoothstep(0.62, 1.15, max(c.r, max(c.g, c.b))) * w;
    }
    vec4 now = vec4(sum, shine) / all;
    // Colour noise goes in here, so the same blur draws it out into soft streaks.
    vec2 spot = floor(vUv * vec2(54.0, 150.0)) + beat * 13.0;
    now.yz += (vec2(h21(spot), h21(spot + 71.3)) - 0.5) * 0.034;
    gl_FragColor = mix(now, texture2D(before, vUv), keep);
  }
`;

/** A wide warm glow round lamps, as cheap glass leaves it. */
const mist = /* glsl */ `
  uniform sampler2D low;
  ${tape}
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 2.4, r = sqrt((float(i) + 0.5) / 12.0) * 0.062;
      vec4 c = texture2D(low, vUv + vec2(cos(a), sin(a)) * r);
      vec3 rgb = max(toRgb(c.xyz), 0.0);
      sum += rgb * rgb * c.a;
    }
    gl_FragColor = vec4(sum / 12.0, 1.0);
  }
`;

const picture = /* glsl */ `
  uniform sampler2D lens, low, glow, letters;
  uniform float line, split, size, beat, rec, track, trackY, run;
  uniform vec2 clear;
  uniform vec3 heads[${MAX_PEOPLE}];
  ${tape}
  /** x: the strokes, y: the dark edge round them; q counts dots from the lower left corner of a text. */
  vec2 text(vec2 q, float row) { return texture2D(letters, vec2(q.x + 2.0, q.y + row) / vec2(72.0, 24.0)).rg; }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float show = smoothstep(line, line + 0.035, p.y) * smoothstep(split - 0.002, split + 0.002, p.x);
    if (show <= 0.0) { gl_FragColor = texture2D(lens, vUv); return; }

    // Whole dots of the picture per scan line, or the lines would beat against it.
    float pitch = max(4.0, floor(size / 210.0 + 0.5));
    float row = floor(gl_FragCoord.y / pitch);
    float luck = h21(vec2(row, beat)), luck2 = h21(vec2(row + 37.0, beat * 1.7));

    // Rows with a face on them hold still.
    float calm = 1.0;
    for (int i = 0; i < ${MAX_PEOPLE}; i++) calm *= mix(1.0, smoothstep(heads[i].z * 1.15, heads[i].z * 1.9, abs(p.y - heads[i].y)), step(0.001, heads[i].z));
    float away = (p.y - trackY) / 0.085;
    float band = exp(-away * away) * track;
    float foot = smoothstep(-0.775, -0.93, p.y);
    float shift = (luck - 0.5) * 0.0011
      + band * calm * (0.016 * sin(p.y * 31.0 + run * 17.0) + (luck - 0.5) * 0.012)
      + foot * foot * (0.05 + 0.02 * sin(run * 3.1)) + foot * (luck - 0.5) * 0.034;
    vec2 at = vUv - vec2(shift, 0.0);
    // Before and after: the untouched half and its white line must not slide in, so the picture folds back there.
    float edge0 = split * 0.5 + 0.5;
    at.x = edge0 + 0.006 + abs(at.x - edge0 - 0.006);

    // Brightness: little detail sideways, all of it up and down, and a faint echo after each edge.
    vec3 near = coded(texture2D(lens, at + vec2(0.0003, 0.0)).rgb) * 0.34
      + coded(texture2D(lens, at + vec2(0.0019, 0.0)).rgb) * 0.2
      + coded(texture2D(lens, at - vec2(0.0015, 0.0)).rgb) * 0.24
      + coded(texture2D(lens, at - vec2(0.0034, 0.0)).rgb) * 0.14
      + coded(texture2D(lens, at + vec2(0.0038, 0.0)).rgb) * 0.08;
    vec3 sharp = toYiq(near);
    float echo = dot(coded(texture2D(lens, vec2(max(at.x - 0.0125, edge0 + 0.003), at.y)).rgb), vec3(0.299, 0.587, 0.114));
    vec4 slow = texture2D(low, at);
    float y = sharp.x + (sharp.x - echo) * 0.07;
    // A third of the true colour stays, so that lips and eyes keep their place.
    vec2 hue = mix(slow.yz, sharp.yz, 0.36) * 1.12;
    // Strong colours give in a little, or coloured lamps burn the skin orange.
    hue /= 1.0 + max(length(hue) - 0.13, 0.0) * 1.3;

    // Grain of the tape: short dashes along the lines, most of them in the dark.
    float dash = streak(gl_FragCoord.x / (pitch * 0.9) + luck * 60.0, row + beat * 5.0) - 0.5;
    y += dash * mix(0.06, 0.02, smoothstep(0.1, 0.75, y));
    // A lost spot now and then: bright at once, then fading out to the right.
    float tail = (p.x + 1.0) * 0.5 - luck2;
    float spark = step(0.9985 - band * calm * 0.12 - foot * 0.2, luck) * step(0.0, tail) * exp(-tail * mix(34.0, 14.0, foot));
    y += spark * (0.34 + 0.3 * foot);
    float hiss = streak(gl_FragCoord.x / (pitch * (2.0 + 5.0 * luck2)) + luck * 90.0, row + beat * 3.0);
    y = mix(y, 0.1 + 0.75 * hiss * hiss * (0.35 + luck), foot * foot * 0.55);
    y += band * calm * (hiss - 0.4) * 0.13;
    hue *= 1.0 - foot * 0.55;

    // The grade: milky plum shadows, a soft shoulder, cream in the lights.
    y = 0.062 + y * 0.95;
    y = y < 0.72 ? y : 0.72 + (y - 0.72) / (1.0 + (y - 0.72) * 1.25);
    // The lines melt together in the lights, as on a tube: skin stays smooth.
    y *= 1.0 + mix(0.036, 0.012, smoothstep(0.28, 0.66, y)) * cos((gl_FragCoord.y / pitch) * 6.28318);
    vec3 c = max(toRgb(vec3(y, hue)), 0.0);
    float light = smoothstep(0.12, 0.8, y);
    c *= mix(vec3(1.02, 0.97, 1.07), vec3(1.03, 1.0, 0.945), light);
    c *= 1.0 - 0.2 * smoothstep(0.55, 1.05, length(p));
    c = c * c;
    vec3 halo = texture2D(glow, at).rgb * vec3(1.0, 0.74, 0.5);
    c += halo * 0.55 / (1.0 + c * 2.0);

    // Date and mark were recorded with the picture, so they smear and shake with it.
    float ink = 0.0;
    vec2 m = p - vec2(shift * 2.0, 0.0);
    vec2 q = (m - vec2(-0.47, m.y > 0.0 ? 0.565 : -0.625)) / ${DOT.toFixed(4)};
    if (q.y > -3.0 && q.y < 10.0 && q.x > -6.0 && q.x < 74.0) {
      float from = m.y > 0.0 ? 14.0 : 2.0;
      vec2 word = m.y > 0.0 ? vec2(q.x - 8.0, q.y) : q;
      float seen = m.y > 0.0 ? clear.x : clear.y;
      vec2 a = text(word, from), b = text(word - vec2(0.45, 0.0), from), far = text(word - vec2(1.3, 0.0), from);
      ink = (a.x * 0.6 + b.x * 0.4) * seen;
      float edge = max(a.y, b.y) * seen;
      c *= 1.0 - 0.62 * edge * (1.0 - ink);
      c = mix(c, vec3(0.9, 0.85, 0.74), ink * 0.94);
      c += vec3(0.05, 0.028, 0.012) * far.x * (seen - ink);
      if (m.y > 0.0) {
        vec2 d = q - vec2(2.6, 3.5);
        float r = length(d);
        float dark = smoothstep(4.1, 3.1, r) * rec * seen;
        float red = smoothstep(3.1, 2.4, r) * rec * seen;
        c = mix(c, c * 0.4, dark * (1.0 - red));
        c = mix(c, vec3(0.74, 0.012, 0.016), red);
        c += vec3(0.12, 0.004, 0.008) * rec * seen * exp(-dot(d - vec2(1.6, 0.0), (d - vec2(1.6, 0.0)) * vec2(0.035, 0.12)));
        ink = max(ink, red);
      }
    }

    vec4 made = vec4(c, ink * 0.6);
    gl_FragColor = show < 1.0 ? mix(texture2D(lens, vUv), made, show) : made;
  }
`;

/** Letters of our own, five dots wide and seven high; a number is one row, its highest bit at the left. */
const glyphs: Record<string, readonly number[]> = {
  R: [30, 17, 17, 30, 20, 18, 17],
  E: [31, 16, 16, 30, 16, 16, 31],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  0: [14, 17, 17, 17, 17, 17, 14],
  1: [4, 12, 4, 4, 4, 4, 14],
  2: [14, 17, 1, 6, 8, 16, 31],
  6: [14, 16, 16, 30, 17, 17, 14],
};

/** 72 x 24 dots: the date below, the mark above. Red: strokes, green: the same, one dot fatter. */
function drawLetters(): CanvasTexture {
  const k = 8;
  const canvas = document.createElement('canvas');
  canvas.width = 72 * k;
  canvas.height = 24 * k;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'lighter';
  const write = (words: string, bottom: number, grow: number, style: string) => {
    g.fillStyle = style;
    g.beginPath();
    [...words].forEach((letter, n) =>
      glyphs[letter]?.forEach((bits, y) => {
        for (let x = 0; x < 5; x++) if (bits & (16 >> x)) g.rect((2 + n * 6 + x - grow) * k, (24 - bottom - 7 + y - grow) * k, (1 + grow * 2) * k, (1 + grow * 2) * k);
      }),
    );
    g.fill();
  };
  for (const [words, bottom] of [['12 DEC 2026', 2], ['REC', 14]] as const) {
    write(words, bottom, 0.08, '#f00');
    write(words, bottom, 0.75, '#0f0');
  }
  const made = new CanvasTexture(canvas);
  made.generateMipmaps = false;
  made.minFilter = LinearFilter;
  return made;
}

/** Left, right, middle height. */
const MARK = [-0.47, -0.22, 0.6] as const;
const DATE = [-0.47, 0.17, -0.59] as const;
/** Hidden already, a text comes back only once the head is well clear, or it would blink with every sway. */
const covers = (h: Head, [left, right, y]: readonly [number, number, number], hidden: boolean) =>
  Math.hypot(Math.max(left - h.x, h.x - right, 0), Math.max(Math.abs(y - h.y) - 0.035, 0)) < h.r * (hidden ? 1.4 : 1.15);
const toward = (from: number, to: number, dt: number) => from + (to - from) * (1 - Math.exp(-dt / (to < from ? 0.05 : 0.25)));

const small = (size: number) => new WebGLRenderTarget(size, size, { depthBuffer: false, type: HalfFloatType });

export function makeCaseta(_inputs: Inputs): Effect {
  const value = (v: Texture | number | null = null) => ({ value: v });
  const heads = Array.from({ length: MAX_PEOPLE }, () => new Vector3());
  /** How far the mark and the date may show: they step aside for a face. */
  const clear = new Vector2(1, 1);
  let markHidden = false;
  let dateHidden = false;
  const first = new Pass(colour, { lens: value(), before: value(), keep: value(0), beat: value(0) });
  const second = new Pass(mist, { low: value() });
  const last = new Pass(picture, {
    lens: value(), low: value(), glow: value(), letters: value(),
    line: value(0), split: value(0), size: value(1), beat: value(0), rec: value(1), track: value(0), trackY: value(0), run: value(0),
    heads: { value: heads }, clear: { value: clear },
  });
  let made: { now: WebGLRenderTarget; before: WebGLRenderTarget; glow: WebGLRenderTarget; letters: CanvasTexture } | null = null;
  const ready = () => (made ??= { now: small(LOW), before: small(LOW), glow: small(GLOW), letters: drawLetters() });
  let fresh = true;
  /** Seconds on the glass, and when the tape slips next. */
  let on = 0;
  let slip = 1.2;

  const run: Effect['run'] = (renderer, shot, out) => {
    const m = ready();
    const dt = Math.min(Math.max(shot.dt, 0), 0.5);
    on += dt;
    const opening = fresh;
    // The tape runs at 25 pictures a second, whatever the screen does.
    const beat = Math.floor(shot.t * 25) % 997;
    if (fresh || dt > 0) {
      const old = m.before;
      m.before = m.now;
      m.now = old;
      first.uniforms.lens.value = shot.lens;
      first.uniforms.before.value = m.before.texture;
      first.uniforms.keep.value = fresh ? 0 : Math.exp(-dt / 0.055);
      first.uniforms.beat.value = beat;
      first.draw(renderer, m.now);
      second.uniforms.low.value = m.now.texture;
      second.draw(renderer, m.glow);
      fresh = false;
    }
    const u = last.uniforms;
    const slipped = (on - slip) / 0.95;
    if (slipped > 1) slip = on + 6 + Math.random() * 5;
    const slipping = slipped > 0 && slipped < 1;
    u.track.value = slipping ? Math.sin(slipped * Math.PI) : 0;
    u.trackY.value = slipping ? -0.75 + slipped * 1.5 : 0;
    u.run.value = on % 600;
    u.rec.value = Math.min(1, Math.max(0, 4.5 - Math.abs(((on % 1.5) - 0.45) * 10)));
    let mark = false;
    let date = false;
    for (let i = 0; i < MAX_PEOPLE; i++) {
      const head = shot.people[i]?.head;
      if (head && covers(head, MARK, markHidden)) mark = true;
      if (head && covers(head, DATE, dateHidden)) date = true;
      if (head) heads[i].set(head.x, head.y, head.r);
      else heads[i].set(0, 0, 0);
    }
    markHidden = mark;
    dateHidden = date;
    if (opening) clear.set(mark ? 0 : 1, date ? 0 : 1);
    else clear.set(toward(clear.x, mark ? 0 : 1, dt), toward(clear.y, date ? 0 : 1, dt));
    u.lens.value = shot.lens;
    u.low.value = m.now.texture;
    u.glow.value = m.glow.texture;
    u.letters.value = m.letters;
    u.line.value = shot.line;
    u.split.value = shot.split;
    u.size.value = shot.size;
    u.beat.value = beat;
    last.draw(renderer, out);
  };

  return {
    warm(renderer) {
      const m = ready();
      renderer.initTexture(m.letters);
      const out = small(8);
      run(renderer, { lens: m.letters, size: 8, t: 0, dt: 0, people: [], line: -1.5, split: -2, accent: '' }, out);
      out.dispose();
      this.rest();
    },
    run,
    rest() {
      fresh = true;
      on = 0;
      slip = 1.2;
      markHidden = dateHidden = false;
    },
  };
}
