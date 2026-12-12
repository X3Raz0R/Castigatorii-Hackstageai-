/** Night in the room, and stars: they rise off the people's outline and pour out of raised hands. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Camera, Color, DataTexture, FloatType, GLSL3, HalfFloatType, NearestFilter, NoBlending, Points, Scene, ShaderMaterial, Vector4, WebGLRenderTarget } from 'three';
import type { Texture, WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Person } from '../people.ts';
import type { Effect, Inputs, Shot } from './pass.ts';
import { Pass } from './pass.ts';

/** Stars live in a square of SIDE x SIDE numbers, worked out on the graphics card. */
const SIDE = 96;
const PEOPLE = 6;
const HANDS = PEOPLE * 2;
/** A picture may come late; stars never jump further than this. */
const LONGEST_S = 0.1;

const HASH = /* glsl */ `
  vec3 h32(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
`;

/**
 * The cut-out, calm: small flicker is averaged away, a real move is followed at once. g: how much moved here.
 * With a big person in front the cut-out may lose the one behind, whom the trackers still see: b is a soft
 * light on that head and chest, so that nobody is left without one. a: the cut-out itself, r: both.
 */
const calm = /* glsl */ `
  uniform vec4 heads[${PEOPLE}], chests[${PEOPLE}]; uniform sampler2D before, fine; uniform float dt, first; varying vec2 vUv;
  float at(vec2 p) { return texture2D(fine, 0.5 - p * 0.5).a; }
  float lost(float some) { return 1.0 - smoothstep(0.45, 0.88, some); }
  void main() {
    vec2 p = vUv * 2.0 - 1.0, e = vec2(0.0032, 0.0);
    float now = at(p) * 0.4 + (at(p + e.xy) + at(p - e.xy) + at(p + e.yx) + at(p - e.yx)) * 0.15;
    vec4 was = texture2D(before, vUv);
    float kept = 0.0;
    for (int i = 0; i < ${PEOPLE}; i++) {
      vec4 h = heads[i], c = chests[i];
      if (h.w <= 0.0 || length(p - h.xy) > h.z * 7.0) continue;
      // Seen from the side the tracker's head and chest reach past the body: only a head whose middle is missing is lost.
      vec2 neck = c.xy + c.zw * 0.12 - h.xy;
      float head = lost(max(at(h.xy), (at(h.xy) + at(h.xy + vec2(0.4, 0.1) * h.z) + at(h.xy - vec2(0.4, 0.1) * h.z) + at(h.xy - vec2(0.0, 0.45) * h.z)) * 0.25));
      float throat = max(head, lost(min(at(h.xy + neck * 0.4), min(at(h.xy + neck * 0.52), at(h.xy + neck * 0.66)))));
      float d = length((p - h.xy) * vec2(1.15, 1.0)) / h.z;
      kept = max(kept, (1.0 - smoothstep(0.6, 1.0, d)) * head);
      // The neck, wider towards the shoulders, so that no head floats alone.
      float along = clamp(dot(p - h.xy, neck) / max(dot(neck, neck), 0.001), 0.0, 1.0);
      d = length(p - h.xy - neck * along) / (h.z * mix(0.8, 1.35, along * along));
      kept = max(kept, (1.0 - smoothstep(0.55, 1.0, d)) * throat);
      d = length(p - c.xy - c.zw * clamp(dot(p - c.xy, c.zw) / max(dot(c.zw, c.zw), 0.001), 0.12, 1.0)) / h.w;
      if (d < 1.05 && throat > 0.0) kept = max(kept, (1.0 - smoothstep(0.55, 1.05, d)) * throat * lost(min(at(c.xy + c.zw * 0.15), at(c.xy + c.zw * 0.42))));
    }
    kept = first > 0.5 ? kept : mix(was.b, kept, 1.0 - exp(-dt * (kept > was.b ? 45.0 : 12.0)));
    float off = abs(now - was.a);
    float body = first > 0.5 ? now : mix(was.a, now, 1.0 - exp(-dt * mix(9.0, 320.0, smoothstep(0.07, 0.34, off))));
    gl_FragColor = vec4(max(body, kept), first > 0.5 ? 0.0 : max(was.g * exp(-dt * 2.4), smoothstep(0.22, 0.7, off)), kept, body);
  }
`;

/** Far around the outline. r: soft cut-out, gb: the way into the person, a: movement nearby. */
const around = /* glsl */ `
  uniform sampler2D body; varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    float all = 0.0;
    for (int i = 0; i < 28; i++) {
      float r = sqrt((float(i) + 0.5) / 28.0), a = float(i) * 2.39996, w = exp(-r * r * 1.5);
      vec2 d = vec2(cos(a), sin(a)) * r;
      vec2 m = texture2D(body, vUv + d * 0.045).rg;
      sum += vec4(m.r, d * m.r * 33.0, m.g) * w;
      all += w;
    }
    gl_FragColor = sum / all;
  }
`;

/** A river of dust across the sky, with dark lanes in it. Alpha: how thick it is. */
const sky = /* glsl */ `
  uniform float now; varying vec2 vUv;
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.53;
    for (int i = 0; i < 4; i++) { s += noise(p) * a; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; }
    return s;
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0, q = p * 1.15 + 20.0;
    float t = now * 0.028;
    vec2 bend = vec2(fbm(q + vec2(t, -t * 0.6)), fbm(q + vec2(7.2 - t * 0.7, 3.1 + t)));
    float body = fbm(q * 1.5 + bend * 1.9);
    float lane = fbm(q * 2.6 + bend * 2.6 + 11.0 - t * 0.5);
    float far = dot(p, vec2(-0.56, 0.83)) - 0.12 + (bend.x - 0.5) * 1.3;
    float river = exp(-far * far * 2.7);
    float thick = river * smoothstep(0.28, 0.78, body);
    float wisp = smoothstep(0.3, 0.72, fbm(q * 4.6 - bend * 3.0 + t));
    vec3 c = mix(vec3(0.002, 0.003, 0.013), vec3(0.005, 0.004, 0.026), vUv.y) + vec3(0.004, 0.003, 0.022) * body;
    c += vec3(0.040, 0.017, 0.135) * thick * (0.45 + 0.8 * wisp);
    c += vec3(0.20, 0.022, 0.098) * thick * thick * smoothstep(0.42, 0.74, bend.y) * (0.25 + wisp);
    c += vec3(0.0, 0.055, 0.092) * smoothstep(0.46, 0.75, bend.x) * body * (0.2 + river) * (0.4 + wisp);
    c *= 1.0 - 0.8 * smoothstep(0.44, 0.68, lane) * river;
    gl_FragColor = vec4(c, thick);
  }
`;

const square = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** One step in the life of every star. place: x y, speed; life: age, span, kind (0 air, 1 outline, 2 hand), own number. */
const move = /* glsl */ `
  precision highp float; precision highp int;
  uniform highp sampler2D place, life; uniform sampler2D body, wide;
  uniform vec4 hands[${HANDS}], pulls[${HANDS}]; uniform int many;
  uniform float dt, now, first; uniform vec2 dice;
  layout(location = 0) out vec4 outPlace; layout(location = 1) out vec4 outLife;
  varying vec2 vUv;
  ${HASH}
  vec2 wind(vec2 p) {
    return vec2(sin(p.y * 4.1 + now * 0.6) + 0.7 * sin(p.y * 9.3 - p.x * 3.0 + now * 1.1), sin(p.x * 4.7 - now * 0.5) + 0.7 * sin(p.x * 8.1 + p.y * 4.0 - now * 0.9));
  }
  void main() {
    ivec2 id = ivec2(gl_FragCoord.xy);
    vec4 a = texelFetch(place, id, 0), b = texelFetch(life, id, 0);
    float kind = vUv.y > 0.7 ? 2.0 : vUv.y > 0.05 ? 1.0 : 0.0;
    vec3 r = h32(vec2(id) + dice * 317.0), s = h32(vec2(id) * 1.7 + dice.yx * 211.0 + 50.0);
    if (first < 0.5 && b.x < b.y) {
      vec2 p = a.xy, v = a.zw;
      vec4 w = texture(wide, p * 0.5 + 0.5);
      if (kind > 1.5) {
        // Falls, and the air turns it round on the way down.
        v += (vec2(0.0, -1.5) + wind(p * 1.2 + b.w * 0.25) * 0.17) * dt;
        v *= exp(-dt * 0.75);
      } else {
        vec2 want = wind(p) * 0.035 + vec2(0.0, kind > 0.5 ? 0.10 + 0.09 * b.w : 0.025);
        // Flows round people, not over them.
        want -= w.gb / (length(w.gb) + 1.0) * smoothstep(0.35, 0.8, w.r) * 0.16;
        v = mix(want, v, exp(-dt * 1.5));
      }
      p += v * dt;
      outPlace = vec4(p, v);
      outLife = vec4(dot(p, p) > 1.6 ? b.y : b.x + dt, b.yzw);
      return;
    }
    outPlace = vec4(9.0, 9.0, 0.0, 0.0);
    outLife = vec4(1.0, 0.0, kind, 0.0);
    if (kind > 1.5) {
      // One hand alone: half of the stars wait, so that it is not a blizzard.
      int k = int(r.x * float(max(many, 2)));
      if (k >= many || first > 0.5) return;
      vec4 h = hands[k], pull = pulls[k];
      if (r.y > h.w * (1.0 - exp(-dt * 5.0))) return;
      // Two jets that turn: in the air they wind round each other.
      float late = s.z * dt;
      float turn = (now - late) * 5.5 + floor(s.x * 2.0) * 3.1416 + float(k) * 1.3, stray = fract(s.x * 2.0);
      vec2 jet = vec2(cos(turn) * 0.23, 0.38 + 0.06 * sin(turn));
      vec3 u = h32(vec2(id.yx) + dice * 97.0);
      float round = u.x * 6.2832;
      vec2 blur = vec2(cos(round), sin(round)) * u.y;
      outPlace = vec4(h.xy - pull.xy * s.z + jet * late + blur * h.z * 0.08 + vec2(0.0, h.z * 0.3), jet * (0.96 + 0.08 * u.z) + blur * 0.02 * (1.0 + 3.0 * stray * stray * stray) + clamp(pull.zw * 0.35, -0.8, 0.8));
      outLife = vec4(late, 1.8 + 0.9 * u.z, kind, s.y);
      return;
    }
    if (kind < 0.5) {
      if (first < 0.5 && r.x > dt * 0.8) return;
      outPlace = vec4((s.xy * 2.0 - 1.0) * 1.05, 0.0, 0.0);
      outLife = vec4(first * r.y * 4.0, 4.0 + 5.0 * r.z, kind, s.z);
      return;
    }
    for (int i = 0; i < 4; i++) {
      vec3 u = h32(vec2(id) * 1.3 + dice * 131.0 + float(i) * 19.7);
      vec2 p = vec2(cos(u.x * 6.2832), sin(u.x * 6.2832)) * sqrt(u.y) * 1.02;
      vec4 w = texture(wide, p * 0.5 + 0.5);
      float steep = dot(w.gb, w.gb);
      if (w.r < 0.12 || w.r > 0.88 || steep < 9.0) continue;
      p += w.gb * clamp((0.42 - w.r) / steep, -0.02, 0.02);
      float here = texture(body, p * 0.5 + 0.5).r;
      if (here < 0.08 || here > 0.92) continue;
      float moved = min(1.0, w.a * 2.2);
      if (r.x > 1.0 - exp(-dt * (0.75 + 7.0 * moved)) && !(first > 0.5 && r.x < 0.4)) return;
      vec2 out2 = -w.gb / sqrt(steep);
      outPlace = vec4(p + (s.xy - 0.5) * 0.012, out2 * (0.03 + 0.1 * r.z) * (1.0 + 2.6 * moved) + vec2(0.0, 0.05 + 0.1 * moved));
      outLife = vec4(first * r.y * 1.5, 1.3 + 2.8 * r.z * r.z + 0.5 * u.z, kind, s.z);
      return;
    }
  }
`;

/** GLOW: only the light the hands' stars throw around them, in a tiny picture. */
const starAt = /* glsl */ `
  uniform highp sampler2D place, life; uniform sampler2D body; uniform vec4 heads[${PEOPLE}];
  uniform float size, now, line, split;
  varying vec4 tint; varying float big;
  ${HASH}
  void main() {
    vec4 a = texture2D(place, position.xy), b = texture2D(life, position.xy);
    float k = b.x / max(b.y, 0.01);
    gl_Position = vec4(a.xy, 0.0, 1.0);
    gl_PointSize = 1.0;
    tint = vec4(0.0); big = 0.0;
    bool hand = b.z > 1.5;
    #ifdef GLOW
      bool on = hand && k < 1.0;
    #else
      bool on = k < 1.0;
    #endif
    if (!on) { gl_Position = vec4(3.0, 3.0, 0.0, 1.0); return; }
    vec3 h = h32(vec2(b.w * 913.0, position.x * 701.0 + position.y * 89.0));
    // What leaves the outline is brightest there, so that one sees where it comes from.
    float bright = (b.z > 0.5 && !hand ? smoothstep(0.0, 0.03, k) * (1.0 + 1.3 * exp(-k * 7.0)) : smoothstep(0.0, hand ? 0.05 : 0.13, k)) * (1.0 - smoothstep(hand ? 0.62 : 0.45, 1.0, k));
    bright *= smoothstep(line, line + 0.03, a.y) * smoothstep(split, split + 0.01, a.x);
    // Nobody wants dots on the face; and what rises behind people stays behind them, but starts right at the hair.
    vec2 ring = hand ? vec2(0.82, 1.15) : vec2(0.55, 0.85);
    for (int i = 0; i < ${PEOPLE}; i++) bright *= 1.0 - 0.94 * (1.0 - smoothstep(heads[i].z * ring.x, heads[i].z * ring.y + 0.001, length((a.xy - heads[i].xy) * vec2(1.12, 1.0))));
    if (!hand) bright *= 1.0 - 0.96 * smoothstep(0.5, 0.95, texture2D(body, a.xy * 0.5 + 0.5).r);
    vec3 cool = mix(vec3(0.45, 0.62, 1.0), vec3(0.72, 0.46, 1.0), h.y);
    vec3 warm = mix(vec3(1.0, 0.70, 0.32), vec3(1.0, 0.46, 0.66), h.y);
    vec3 c = mix(vec3(0.95, 0.93, 1.0), h.x < (hand ? 0.5 : 0.24) ? warm : cool, 0.8);
    #ifdef GLOW
      tint = vec4(mix(c, vec3(0.52, 0.34, 1.0), 0.75) * bright * (1.0 - 0.6 * k), 1.0);
      gl_PointSize = 0.12 * size;
    #else
      bright *= 0.62 + 0.38 * sin(now * (3.0 + 7.0 * h.y) + h.z * 40.0);
      big = h.z > (hand ? 0.955 : 0.968) ? 1.0 : 0.0;
      float wide = big > 0.5 ? 0.020 + 0.014 * h.x : 0.0038 + 0.0052 * h.z * h.z * h.z;
      tint = vec4(c * bright * (big > 0.5 ? 2.4 : 0.75 + 1.5 * h.z * h.z * h.z), 1.0);
      gl_PointSize = max(3.0, wide * size);
    #endif
  }
`;

const star = /* glsl */ `
  varying vec4 tint; varying float big;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    if (d > 1.0) discard;
    #ifdef GLOW
      float lit = exp(-d * 3.6) * 0.011;
    #else
      float lit = exp(-d * 4.6);
      if (big > 0.5) {
        vec2 q = abs(p);
        lit = exp(-d * 60.0) * 1.6 + exp(-d * 9.0) * 0.13 + exp(-q.x * 26.0 - q.y * 3.4) * 0.6 + exp(-q.y * 26.0 - q.x * 4.6) * 0.45;
      }
    #endif
    gl_FragColor = vec4(tint.rgb * lit * (1.0 - d), 1.0);
  }
`;

const together = /* glsl */ `
  uniform sampler2D lens, body, wide, night, stars, glow; uniform float size, now, line, split; varying vec2 vUv;
  ${HASH}
  vec3 field(vec2 p, float n, float often, float thick) {
    vec2 g = p * n, id = floor(g);
    vec3 h = h32(id + n);
    vec2 d = (fract(g) - 0.2 - 0.6 * h.xy) / n * size * 0.5;
    float b = smoothstep(1.0 - often * (0.45 + thick), 1.0, h.z);
    return mix(vec3(0.62, 0.74, 1.0), vec3(1.0, 0.86, 0.72), h.x) * exp(-dot(d, d) * 0.55) * b * b * b * (0.75 + 0.25 * sin(now * (1.0 + 3.0 * h.y) + h.x * 40.0));
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    vec4 real = texture2D(lens, vUv);
    float edge = p.y - line - 0.006 * sin(p.x * 9.0 + now * 7.0) - 0.004 * sin(p.x * 23.0 - now * 11.0);
    float show = smoothstep(0.0, 0.016, edge) * smoothstep(split - 0.002, split + 0.002, p.x);
    // Outside the round glass nobody looks.
    if (show <= 0.0 || dot(p, p) > 1.06) { gl_FragColor = real; return; }
    vec4 cut = texture2D(body, vUv);
    float m = cut.a;
    vec4 w = texture2D(wide, vUv), air = texture2D(night, vUv);
    vec3 light = texture2D(glow, vUv).rgb, dust = texture2D(stars, vUv).rgb;
    // The camera's own edge carries some of the bright room: cut a little inside it.
    float person = max(smoothstep(0.64, 0.93, m), cut.b);
    float lum = dot(real.rgb, vec3(0.3, 0.59, 0.11));
    // The room is still there, as by moonlight.
    vec3 dark = air.rgb + vec3(0.20, 0.24, 0.52) * lum / (1.0 + 3.0 * lum) * 0.2;
    if (w.r < 0.5) dark += (field(p + now * 0.0012, 31.0, 0.34, air.a) * 1.5 + field(p + now * 0.0017, 11.0, 0.2, air.a) * 2.8) * (1.0 - smoothstep(0.05, 0.5, w.r));
    dark += vec3(0.05, 0.03, 0.15) * w.r * w.r + light * 0.55;
    // The glass lays a warm grey veil over all that is added: taken off here, so that night is blue and deep.
    dark = dark * (1.0 - 0.3 * dot(p, p)) - vec3(0.012, 0.011, 0.004);
    // The sky's light on the outline: violet from the left, pale blue from the right, most from above.
    vec2 away = -w.gb / (length(w.gb) + 2.0);
    // Only where the cut-out ends within a few points: a soft edge, as of hair, gets no band of light.
    float beyond = texture2D(body, vUv + away * 0.008).a;
    float rim = smoothstep(0.6, 0.85, m) * (1.0 - smoothstep(0.3, 0.75, beyond)) * (1.0 - smoothstep(0.6, 0.92, w.r)) * (0.5 + 0.5 * clamp(away.y + 0.35 + abs(away.x) * 0.5, 0.0, 1.0));
    rim *= 1.0 - cut.b;
    vec3 from = mix(vec3(0.56, 0.30, 1.0), vec3(0.30, 0.62, 1.0), smoothstep(-0.6, 0.6, away.x));
    // Light that only the trackers ask for may carry some room with it: bluer, as by night.
    float alone = cut.b * (1.0 - smoothstep(0.6, 0.94, m));
    vec3 lit = real.rgb * mix(vec3(1.0), vec3(0.8, 0.9, 1.2), alone) * mix(0.4, 1.0, max(smoothstep(0.6, 0.94, m), cut.b * 0.65)) + from * rim * (0.2 + 0.9 * lum) + light * (0.08 + 0.7 * real.rgb);
    float shine = clamp(dot(dust, vec3(0.6)) + rim * 0.7 + dot(light, vec3(0.5)), 0.0, 1.0);
    vec3 c = mix(dark, lit, person) + dust;
    gl_FragColor = mix(real, vec4(c, max(real.a, max(1.0 - person, shine))), show);
  }
`;

const small = (size: number) => new WebGLRenderTarget(size, size, { depthBuffer: false, type: HalfFloatType });
const states = () => new WebGLRenderTarget(SIDE, SIDE, { depthBuffer: false, type: FloatType, count: 2, minFilter: NearestFilter, magFilter: NearestFilter });

export function makeStele(inputs: Inputs): Effect {
  const tex = (value: Texture | null = null): { value: Texture | null } => ({ value });
  const number = (value: number): { value: number } => ({ value });
  const body = tex();
  const wide = tex();
  const place = tex();
  const life = tex();
  const now = number(0);
  const dt = number(0);
  const first = number(1);
  const size = number(1000);
  const line = number(-2);
  const split = number(-2);
  /** w: half the width of the chest, 0: nobody sure enough. */
  const heads = { value: Array.from({ length: PEOPLE }, () => new Vector4()) };
  /** From the shoulders' middle, and the way down to the hips. */
  const chests = { value: Array.from({ length: PEOPLE }, () => new Vector4()) };
  const hands = { value: Array.from({ length: HANDS }, () => new Vector4()) };
  const pulls = { value: Array.from({ length: HANDS }, () => new Vector4()) };
  const many = number(0);
  const dice = { value: [0, 0] };

  const calmer = new Pass(calm, { before: tex(), fine: tex(inputs.fine), heads, chests, dt, first });
  const wider = new Pass(around, { body });
  const night = new Pass(sky, { now });
  const stars = tex();
  const glow = tex();
  const last = new Pass(together, { lens: tex(), body, wide, night: tex(), stars, glow, size, now, line, split });
  const mover = new FullScreenQuad(
    new ShaderMaterial({ glslVersion: GLSL3, vertexShader: square, fragmentShader: move, uniforms: { place, life, body, wide, hands, pulls, many, dt, now, first, dice }, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false }),
  );

  const where = new Float32Array(SIDE * SIDE * 3);
  for (let i = 0; i < SIDE * SIDE; i++) {
    where[i * 3] = ((i % SIDE) + 0.5) / SIDE;
    where[i * 3 + 1] = (Math.floor(i / SIDE) + 0.5) / SIDE;
  }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(where, 3));
  const sprinkle = (px: { value: number }, defines: Record<string, number>): Scene => {
    const points = new Points(geometry, new ShaderMaterial({ defines, vertexShader: starAt, fragmentShader: star, uniforms: { place, life, body, heads, size: px, now, line, split }, depthTest: false, depthWrite: false, transparent: true, blending: AdditiveBlending, toneMapped: false }));
    points.frustumCulled = false;
    const scene = new Scene();
    scene.background = new Color(0, 0, 0);
    scene.add(points);
    return scene;
  };
  const GLOW = 80;
  const near = sprinkle(size, {});
  const lamp = sprinkle(number(GLOW), { GLOW: 1 });
  const eye = new Camera();

  let bodies: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  let flock: [WebGLRenderTarget, WebGLRenderTarget];
  let wides: WebGLRenderTarget;
  let skies: WebGLRenderTarget;
  let dust: WebGLRenderTarget;
  let lights: WebGLRenderTarget;
  let turn = 0;
  let drawn = 0;
  /** Each hand's last place and how open it is, when seen; by the person's number in view. */
  const known = new Float32Array(HANDS * 4);

  const follow = (people: readonly Person[], s: number): void => {
    for (let i = 0; i < PEOPLE; i++) {
      const p = people[i];
      if (!p) {
        heads.value[i].set(9, 9, 0, 0);
        continue;
      }
      const sure = p.age > 0.2 && p.missing < 0.1 && p.head.r > 0.05;
      heads.value[i].set(p.head.x, p.head.y, p.head.r, sure ? Math.max(p.head.r, Math.hypot(p.side[0], p.side[1])) : 0);
      chests.value[i].set(p.top[0], p.top[1], p.down[0], p.down[1]);
    }
    let n = 0;
    for (const p of people) {
      for (let side = 0; side < 2; side++) {
        const h = p.hands[side];
        const at = ((p.slot % PEOPLE) * 2 + side) * 4;
        if (known[at + 3] < now.value - 0.5) known[at + 2] = 0;
        const open = h.up ? Math.min(1, known[at + 2] + s * 5) : Math.max(0, known[at + 2] - s * 6);
        // Just raised, or another person's hand: it has not travelled.
        let dx = known[at + 2] > 0 ? h.x - known[at] : 0;
        let dy = known[at + 2] > 0 ? h.y - known[at + 1] : 0;
        if (Math.hypot(dx, dy) > 0.5) dx = dy = 0;
        known[at] = h.x;
        known[at + 1] = h.y;
        known[at + 2] = open;
        known[at + 3] = now.value;
        if (open <= 0 || n >= HANDS) continue;
        hands.value[n].set(h.x, h.y, h.size, open);
        pulls.value[n].set(dx, dy, dx / s, dy / s);
        n++;
      }
    }
    many.value = n;
  };

  const run = (renderer: WebGLRenderer, shot: Shot, out: WebGLRenderTarget): void => {
    if (!bodies) {
      bodies = [small(384), small(384)];
      flock = [states(), states()];
      wides = small(128);
      skies = small(256);
      lights = small(GLOW);
      dust = small(shot.size);
    }
    if (dust.width !== shot.size) dust.setSize(shot.size, shot.size);
    size.value = shot.size;
    now.value = shot.t;
    line.value = shot.line;
    split.value = shot.split;
    const s = first.value ? 0.016 : Math.min(LONGEST_S, Math.max(0, shot.dt));
    if (s > 0) {
      dt.value = s;
      follow(shot.people, s);
      dice.value[0] = Math.random();
      dice.value[1] = Math.random();
      const was = turn;
      turn = 1 - turn;
      calmer.uniforms.before.value = bodies[was].texture;
      calmer.draw(renderer, bodies[turn]);
      body.value = bodies[turn].texture;
      wider.draw(renderer, wides);
      wide.value = wides.texture;
      place.value = flock[was].textures[0];
      life.value = flock[was].textures[1];
      renderer.setRenderTarget(flock[turn]);
      mover.render(renderer);
      place.value = flock[turn].textures[0];
      life.value = flock[turn].textures[1];
      // The sky moves so slowly that every third picture is enough.
      if (first.value || drawn++ % 3 === 0) night.draw(renderer, skies);
      first.value = 0;
    }
    renderer.setRenderTarget(dust);
    renderer.render(near, eye);
    renderer.setRenderTarget(lights);
    renderer.render(lamp, eye);
    const u = last.uniforms;
    u.lens.value = shot.lens;
    u.night.value = skies.texture;
    stars.value = dust.texture;
    glow.value = lights.texture;
    last.draw(renderer, out);
  };
  const rest = (): void => {
    first.value = 1;
    known.fill(0);
  };

  return {
    warm(renderer) {
      const blank = new DataTexture(new Uint8Array(4), 1, 1);
      blank.needsUpdate = true;
      const out = small(4);
      run(renderer, { lens: blank, size: 1000, t: 0, dt: 0.016, people: [], line: -2, split: -2, accent: '' }, out);
      out.dispose();
      blank.dispose();
      rest();
    },
    run,
    rest,
  };
}
