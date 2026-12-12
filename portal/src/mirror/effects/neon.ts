/** A glowing glass tube round everybody, the light it throws on them and on the dark room, sparks at raised hands. */
import { HalfFloatType, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { Texture, WebGLRenderer } from 'three';
import { MAX_PEOPLE } from '../people.ts';
import type { Effect, Inputs, Shot } from './pass.ts';
import { Pass } from './pass.ts';

const FIELD = 256;
/** Raised hands with sparks at one time, and pairs of hands with a spark between them. */
const HANDS = 6;
const LINKS = 2;
/** Farther apart than this no spark jumps from hand to hand. */
const REACH = 0.85;

/** The cut-out, calm over time: a trembling edge is held back, a moving arm is followed at once. */
const CALM = /* glsl */ `
  uniform sampler2D fine, past; uniform float dt, fresh; uniform vec4 heads[${MAX_PEOPLE}], necks[${MAX_PEOPLE}], bodies[${MAX_PEOPLE}]; varying vec2 vUv;
  float there(vec2 p) { return textureLod(fine, 0.5 - p * 0.5, 0.0).a; }
  void main() {
    vec2 uv = 1.0 - vUv, p = vUv * 2.0 - 1.0;
    const float o = 0.75 / 768.0;
    float m = texture2D(fine, uv + vec2(o, o)).a + texture2D(fine, uv + vec2(-o, o)).a + texture2D(fine, uv + vec2(o, -o)).a + texture2D(fine, uv - vec2(o, o)).a;
    m = smoothstep(0.25, 0.75, m * 0.25);
    // The cut-out sometimes misses half a face farther back: where a head is known, there is one.
    for (int i = 0; i < ${MAX_PEOPLE}; i++) {
      vec4 h = heads[i];
      if (h.w <= 0.0) continue;
      vec2 q = p - h.xy, a = necks[i].xy - h.xy;
      float neck = length(q - a * clamp(dot(q, a) / max(dot(a, a), 1e-4), 0.0, 0.85));
      // A head that is all there keeps its own edge: the known one is a little late and would bulge out of it.
      float bare = 1.0 - smoothstep(0.7, 0.98, (there(h.xy) + there(h.xy + vec2(0.5 * h.z, 0.0)) + there(h.xy - vec2(0.5 * h.z, 0.0)) + there(h.xy + vec2(0.0, 0.6 * h.z))) * 0.25);
      m = max(m, h.w * bare * smoothstep(1.0, 0.8, min(length(q / vec2(0.84, q.y > 0.0 ? 1.06 : 0.95)), neck / 0.52) / h.z));
      // And under it a body, where the cut-out has no chest: the tube runs down the shoulders instead of closing under the chin.
      vec2 top = necks[i].xy, side = bodies[i].xy, down = bodies[i].zw;
      float gap = 1.0 - smoothstep(0.6, 0.95, (there(top + down * 0.2) + there(top + down * 0.15 + side * 0.8) + there(top + down * 0.15 - side * 0.8)) / 3.0);
      if (gap <= 0.0) continue;
      q = p - top;
      float tall = max(length(down), 0.01), along = clamp(dot(q, side) / max(dot(side, side), 1e-4), -1.0, 1.0);
      // Shoulders slope.
      float arm = length(q - side * along - down / tall * h.z * 0.42 * abs(along)) / 0.42;
      float u = dot(q, down) / (tall * tall), v = abs(q.x * down.y - q.y * down.x) / tall;
      float trunk = u > 0.0 && u * tall > 0.42 * v ? h.z + (v - max(length(side), 0.6 * h.z) * mix(1.08, 0.9, min(u, 1.0))) * 2.0 : 9.0;
      m = max(m, h.w * gap * smoothstep(1.0, 0.8, min(arm, trunk) / h.z));
    }
    float was = texture2D(past, vUv).r;
    float speed = mix(7.0, 48.0, smoothstep(0.3, 0.85, abs(m - was)));
    gl_FragColor = vec4(mix(was, m, max(fresh, 1.0 - exp(-dt * speed))));
  }
`;

const BLUR = /* glsl */ `
  uniform sampler2D from; uniform vec2 way; varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(from, vUv) * 0.15528
      + (texture2D(from, vUv + way * 1.4448) + texture2D(from, vUv - way * 1.4448)) * 0.25973
      + (texture2D(from, vUv + way * 3.3734) + texture2D(from, vUv - way * 3.3734)) * 0.12735
      + (texture2D(from, vUv + way * 5.3072) + texture2D(from, vUv - way * 5.3072)) * 0.03528;
  }
`;

/**
 * How far it is to the outline, in mirror units, positive on the person. Unlike the cut-out
 * this stays a straight slope across the edge, so a small picture still gives a sharp tube.
 * g: person, b: how sure the edge is (a vague cut-out gets no tube instead of a smear),
 * a: somebody's face, also when the cut-out missed it.
 */
const DISTANCE = /* glsl */ `
  uniform sampler2D from, around; uniform vec4 heads[${MAX_PEOPLE}]; varying vec2 vUv;
  // What is all round a spot has a say: small holes close and crumbs vanish, they would make little loops of tube.
  float at(vec2 uv) { return mix(texture2D(from, uv).r, texture2D(around, uv).r, 0.35); }
  void main() {
    const float e = 1.0 / ${FIELD}.0;
    float m = at(vUv);
    float x = at(vUv + vec2(e, 0.0)) - at(vUv - vec2(e, 0.0)), y = at(vUv + vec2(0.0, e)) - at(vUv - vec2(0.0, e));
    // Per mirror unit: two texels apart, and the mirror is two units wide.
    float all = texture2D(around, vUv).r, face = 0.0;
    for (int i = 0; i < ${MAX_PEOPLE}; i++) if (heads[i].z > 0.0) face = max(face, smoothstep(1.15, 0.9, length(vUv * 2.0 - 1.0 - heads[i].xy) / heads[i].z));
    float slope = length(vec2(x, y)) * ${FIELD}.0 * 0.25;
    gl_FragColor = vec4(clamp((m - 0.42) / max(slope, 0.6), -0.3, 0.3), m, smoothstep(2.0, 5.0, slope) * smoothstep(0.1, 0.22, all) * smoothstep(0.94, 0.82, all), face);
  }
`;

/** Shared by the sharp picture and the small one the glow is made from. */
const LIGHTS = /* glsl */ `
  #define TUBE 0.0105
  uniform sampler2D field; uniform float t, lit, ring; uniform int many; uniform vec4 hands[${HANDS}], links[${LINKS}]; uniform vec2 ways[${HANDS}]; uniform vec3 sparks[${LINKS}];

  float h11(float x) { x = fract(x * 0.1031); x *= x + 33.33; return fract(x * (x + x)); }
  // Straight pieces between the points: lightning has corners.
  float jag(float x) { float i = floor(x); return mix(h11(i), h11(i + 1.0), x - i) - 0.5; }

  // Warm light climbs slowly along both sides of the body; now and then a bit of cyan passes by.
  vec3 hue(float phase) {
    float warm = 0.5 + 0.5 * sin(phase);
    float cold = smoothstep(0.86, 1.0, sin(phase * 0.5 + 2.3562));
    return mix(mix(vec3(1.0, 0.07, 0.36), vec3(1.0, 0.36, 0.045), warm * warm), vec3(0.05, 0.62, 1.0), cold);
  }
  vec3 bodyHue(vec2 p) { return hue(3.1 * p.y + 0.9 * sin(1.9 * p.x + 0.23 * t) + 1.3 * p.x - 0.75 * t); }
  vec3 ringHue(vec2 p) { return hue(2.0 * atan(p.y, p.x) - 0.5 * t); }

  // x: the white thread, y: the light round it.
  vec2 glass(float d) {
    float q = d / TUBE;
    return vec2(exp(-q * q * 7.0), smoothstep(1.0, 0.55, abs(q)));
  }

  vec3 gas(vec3 own, vec2 g) { return own * g.y * 1.25 + mix(own, vec3(1.0, 0.93, 0.86), 0.72) * g.x * 2.6; }

  // x: the thread of a spark, y: the light round it.
  vec2 bolt(float d, float width) { float q = d / width; return vec2(exp(-q * q), 0.3 * exp(-d / 0.012)); }

  // The skeleton also guesses hands it cannot see: no spark from where nobody is.
  float held(vec2 p) { return smoothstep(0.3, 0.55, textureLod(field, p * 0.5 + 0.5, 0.0).g); }

  vec2 arcs(vec2 p) {
    vec2 sum = vec2(0.0);
    for (int i = 0; i < many; i++) {
      vec4 h = hands[i];
      vec2 q = (p - h.xy) / max(h.z, 0.01);
      float r = length(q);
      if (r > 3.3 || r < 0.6) continue;
      float real = h.w * held(h.xy);
      if (real <= 0.0) continue;
      for (int k = 0; k < 4; k++) {
        float beat = t * 1.7 + ways[i].y + float(k) * 0.27, born = floor(beat), life = beat - born;
        if (life > 0.85) continue;
        float id = born * 7.0 + float(k) * 31.0 + ways[i].y * 13.0;
        float way = ways[i].x + (float(k) - 1.5) * 0.62 + (h11(id) - 0.5) * 0.7;
        vec2 to = vec2(sin(way), cos(way));
        float u = dot(q, to) - 0.7, v = q.x * to.y - q.y * to.x;
        // Most spots are nowhere near this spark: out before the dear part.
        if (u <= 0.0 || u > 2.4 || abs(v) > 0.55 + 0.25 * u * u) continue;
        float at = (h11(id + 3.0) - 0.5) * 0.5 * u * u + (jag(u * 3.3 + id) * 0.5 + jag(u * 8.5 + id + floor(t * 12.0) * 5.0) * 0.17) * min(u * 3.0, 1.0);
        float end = 1.2 + 1.2 * h11(id + 9.0);
        float there = smoothstep(0.0, 0.15, u) * smoothstep(end, end * 0.4, u) * smoothstep(0.0, 0.07, life) * smoothstep(0.85, 0.45, life);
        sum += bolt(abs(v - at) * h.z * 0.8, 0.0062 - 0.0022 * min(u, 1.0)) * there * real;
      }
    }
    for (int i = 0; i < ${LINKS}; i++) {
      vec4 l = links[i];
      float on = sparks[i].x;
      if (on <= 0.0) continue;
      vec2 a = l.zw - l.xy;
      float far = max(length(a), 0.01);
      a /= far;
      vec2 q = p - l.xy;
      float u = dot(q, a) / far;
      if (u <= 0.0 || u >= 1.0) continue;
      float v = q.x * -a.y + q.y * a.x;
      if (v < -0.2 * far || v > 0.45 * far) continue;
      on *= held(l.xy - a * sparks[i].z) * held(l.zw + a * sparks[i].z);
      if (on <= 0.0) continue;
      float arch = 4.0 * u * (1.0 - u), seed = sparks[i].y + floor(t * 3.0) * 17.0;
      for (int k = 0; k < 2; k++) {
        float s = seed + float(k) * 50.0;
        float at = far * (0.2 * arch + min(arch * 1.6, 1.0) * (jag(u * 7.0 + s) * 0.17 + jag(u * 19.0 + s + floor(t * 12.0) * 7.0) * 0.06));
        sum += bolt(abs(v - at), k == 0 ? 0.0065 : 0.0038) * on * (k == 0 ? 1.0 : 0.5) * smoothstep(0.0, 0.06, arch);
      }
    }
    return sum;
  }
`;

const EMIT = /* glsl */ `
  varying vec2 vUv;
  ${LIGHTS}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    vec4 f = texture2D(field, vUv);
    // Wider than a texel, or the glow would tremble as the tube crosses the grid.
    vec3 c = bodyHue(p) * smoothstep(1.7, 0.4, abs(f.r) / TUBE) * f.b * lit;
    if (ring > 0.0) c += ringHue(p) * smoothstep(1.7, 0.4, abs(length(p) - 0.8) / TUBE) * ring * (1.0 - smoothstep(0.2, 0.62, f.g));
    if (many > 0) c += vec3(0.28, 0.6, 1.0) * min(arcs(p).x, 1.5) * (1.0 - max(smoothstep(0.3, 0.6, f.g), f.a)) * 1.1;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const SHOW = /* glsl */ `
  uniform sampler2D lens, near, mid, wide; uniform float line, split, dark; varying vec2 vUv;
  const vec3 EYE = vec3(0.3, 0.59, 0.11);
  ${LIGHTS}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    vec4 src = texture2D(lens, vUv);
    float on = smoothstep(line - 0.004, line + 0.03, p.y) * smoothstep(split - 0.001, split + 0.001, p.x);
    gl_FragColor = src;
    if (on <= 0.0) return;
    vec4 f = texture2D(field, vUv);
    vec3 n = texture2D(near, vUv).rgb, m = texture2D(mid, vUv).rgb, w = texture2D(wide, vUv).rgb;

    float person = smoothstep(0.2, 0.62, f.g);
    float grey = dot(src.rgb, EYE);
    vec3 light = m * 2.4 + w * 7.0;
    // The room goes to sleep, but what the tube shines on can still be made out.
    vec3 room = mix(src.rgb, vec3(grey) * vec3(0.8, 0.82, 1.2), 0.45) * (mix(1.0, 0.085, dark) + light);
    vec3 body = src.rgb * (mix(1.0, 0.74, dark) + light * 0.95 + n * 1.2);
    // A little of the light stays on dark clothes too.
    body += light * 0.02;
    vec3 c = mix(room, body, person);
    // What hangs in the air shows behind people more than in front of them.
    vec3 glow = n * 0.9 + m * mix(1.0, 0.5, person) + w * mix(0.85, 0.2, person);

    vec2 g = glass(f.r) * f.b * lit, gr = glass(length(p) - 0.8) * ring * (1.0 - person);
    vec3 tube = vec3(0.0);
    if (g.y > 0.0) tube += gas(bodyHue(p), g);
    if (gr.y > 0.0) tube += gas(ringHue(p), gr);
    // Sparks leap off the tube into the dark, never across a face.
    vec2 a = many > 0 && person < 1.0 ? arcs(p) * (1.0 - max(person, f.a)) : vec2(0.0);
    glow += mix(vec3(0.1, 0.5, 1.0), vec3(0.8, 0.94, 1.0), min(a.x, 1.0)) * a.x * 2.6 + vec3(0.12, 0.5, 1.0) * a.y;

    c = c * (1.0 - 0.75 * min(g.y + gr.y, 1.0)) + glow + tube;
    float ours = dot(glow + tube, EYE);
    gl_FragColor = mix(src, vec4(c, max(src.a, clamp(1.6 * ours / (dot(c, EYE) + 0.02), 0.0, 1.0))), on);
  }
`;

const small = (size: number): WebGLRenderTarget => new WebGLRenderTarget(size, size, { depthBuffer: false, type: HalfFloatType });
const ease = (v: number, to: number, speed: number, dt: number): number => v + (to - v) * (1 - Math.exp(-dt * speed));

interface Spark {
  x: number;
  y: number;
  size: number;
  lean: number;
  on: number;
}

export function makeNeon(inputs: Inputs): Effect {
  let past = small(FIELD);
  let now = small(FIELD);
  const half = small(FIELD);
  const field = small(FIELD);
  const near = small(FIELD);
  const mid = [small(128), small(128)];
  const wide = [small(64), small(64)];

  const lights = {
    t: { value: 0 },
    lit: { value: 0 },
    ring: { value: 0 },
    many: { value: 0 },
    hands: { value: Array.from({ length: HANDS }, () => new Vector4()) },
    ways: { value: Array.from({ length: HANDS }, () => new Vector2()) },
    links: { value: Array.from({ length: LINKS }, () => new Vector4()) },
    sparks: { value: Array.from({ length: LINKS }, () => new Vector3()) },
  };
  const heads = Array.from({ length: MAX_PEOPLE }, () => new Vector4());
  const necks = Array.from({ length: MAX_PEOPLE }, () => new Vector4());
  const bodies = Array.from({ length: MAX_PEOPLE }, () => new Vector4());
  const ids = new Int32Array(MAX_PEOPLE);
  const here = new Uint8Array(MAX_PEOPLE);
  const calm = new Pass(CALM, { fine: { value: inputs.fine }, past: { value: null }, dt: { value: 0 }, fresh: { value: 1 }, heads: { value: heads }, necks: { value: necks }, bodies: { value: bodies } });
  const blur = new Pass(BLUR, { from: { value: null }, way: { value: new Vector2() } });
  const distance = new Pass(DISTANCE, { from: { value: near.texture }, around: { value: mid[1].texture }, heads: { value: heads } });
  const emit = new Pass(EMIT, { field: { value: field.texture }, ...lights });
  const show = new Pass(SHOW, {
    lens: { value: null as Texture | null },
    field: { value: field.texture },
    near: { value: near.texture },
    mid: { value: mid[1].texture },
    wide: { value: wide[1].texture },
    line: { value: 0 },
    split: { value: -2 },
    dark: { value: 0 },
    ...lights,
  });

  const sparks: Spark[] = Array.from({ length: MAX_PEOPLE * 2 }, () => ({ x: 0, y: 0, size: 0.1, lean: 0, on: 0 }));
  const seen = new Uint8Array(sparks.length);
  const linked = new Float32Array(sparks.length * sparks.length);
  let begun = false;
  let there = 0;
  /** Seconds with nobody seen. */
  let alone = 9;
  let age = 0;

  const smear = (renderer: WebGLRenderer, from: WebGLRenderTarget, over: WebGLRenderTarget, to: WebGLRenderTarget, step: number): void => {
    const way = blur.uniforms.way.value as Vector2;
    blur.uniforms.from.value = from.texture;
    way.set(step / to.width, 0);
    blur.draw(renderer, over);
    blur.uniforms.from.value = over.texture;
    way.set(0, step / to.width);
    blur.draw(renderer, to);
  };

  const follow = (shot: Shot, dt: number): void => {
    seen.fill(0);
    here.fill(0);
    for (const p of shot.people) {
      const { x, y, r } = p.head;
      // Only for a head that keeps still: a quick one is drawn a little ahead of its own cut-out.
      const at = necks[p.slot];
      here[p.slot] = 1;
      const known = begun && ids[p.slot] === p.id;
      ids[p.slot] = p.id;
      at.z = known ? ease(at.z, x, 6, dt) : x;
      at.w = known ? ease(at.w, y, 6, dt) : y;
      const off = Math.hypot(at.z - x, at.w - y) / r;
      const sure = Math.max(0, 1 - p.missing * 2.5) * (1 - Math.min(1, Math.max(0, off * 2.5 - 0.5)));
      // Comes and goes slowly, or the tube round a dancer would go on and off with the dance.
      const was = known ? heads[p.slot].w : 0;
      heads[p.slot].set(x, y, r, begun ? ease(was, sure, sure > was ? 5 : 2.5, dt) : sure);
      at.x = p.top[0];
      at.y = p.top[1];
      bodies[p.slot].set(p.side[0], p.side[1], p.down[0], p.down[1]);
      for (let h = 0; h < 2; h++) {
        const i = p.slot * 2 + h;
        const s = sparks[i];
        const hand = p.hands[h];
        if (!s || !hand.up) continue;
        seen[i] = 1;
        s.x = hand.x;
        s.y = hand.y;
        s.size = Math.max(hand.size, 0.05);
        s.lean = hand.lean;
      }
    }
    for (let i = 0; i < MAX_PEOPLE; i++) {
      const h = heads[i];
      if (h.z === 0 || here[i]) continue;
      h.w = begun ? ease(h.w, 0, 4, dt) : 0;
      if (h.w < 0.03) h.z = h.w = 0;
    }
    let n = 0;
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      s.on = ease(s.on, seen[i], seen[i] ? 9 : 14, dt);
      if (s.on < 0.02 || n >= HANDS) continue;
      lights.hands.value[n].set(s.x, s.y, s.size, s.on);
      lights.ways.value[n++].set(s.lean, i * 1.37);
    }
    lights.many.value = n;
    n = 0;
    for (let i = 0; i < sparks.length; i++) {
      for (let j = i + 1; j < sparks.length; j++) {
        const a = sparks[i];
        const b = sparks[j];
        const k = i * sparks.length + j;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const far = Math.hypot(dx, dy);
        const edge = (a.size + b.size) * 0.5;
        linked[k] = ease(linked[k], seen[i] && seen[j] && far < REACH && far > edge * 2.6 && clear(shot, a, b) ? 1 : 0, 10, dt);
        if (linked[k] < 0.02 || n >= LINKS || far < 0.01) continue;
        // From the rim of one hand to the rim of the other, always left to right so that it arches up.
        const turn = dx < 0 ? -1 : 1;
        const l = dx < 0 ? b : a;
        const r = dx < 0 ? a : b;
        const ux = (dx / far) * turn * edge * 0.8;
        const uy = (dy / far) * turn * edge * 0.8;
        lights.links.value[n].set(l.x + ux, l.y + uy, r.x - ux, r.y - uy);
        lights.sparks.value[n++].set(linked[k] * Math.min(a.on, b.on), k * 3.7, edge * 0.8);
      }
    }
    for (; n < LINKS; n++) lights.sparks.value[n].x = 0;
  };

  /** No spark across anybody's face. */
  const clear = (shot: Shot, a: Spark, b: Spark): boolean => {
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    for (const p of shot.people)
      for (let k = 1; k < 6; k++) {
        const u = k / 6;
        const lift = far * 0.8 * u * (1 - u);
        if (Math.hypot(a.x + (b.x - a.x) * u - p.head.x, a.y + (b.y - a.y) * u + lift - p.head.y) < p.head.r * 1.15) return false;
      }
    return true;
  };

  const run = (renderer: WebGLRenderer, shot: Shot, out: WebGLRenderTarget): void => {
    const dt = Math.min(Math.max(shot.dt, 0), 0.1);
    alone = shot.people.length > 0 ? 0 : alone + dt;
    // The trackers lose people who turn away for a moment: that does not switch the tube off.
    const somebody = alone < 1.5;
    there = begun ? ease(there, somebody ? 1 : 0, somebody ? 6 : 2.5, dt) : somebody ? 1 : 0;
    age = there < 0.05 ? 0 : age + dt;
    // A tube that has just been switched on blinks twice before it stays.
    const start = age < 0.1 ? 0.75 : age < 0.17 ? 0.25 : age < 0.3 ? 0.85 : age < 0.36 ? 0.45 : 1;
    lights.t.value = shot.t % 3600;
    lights.lit.value = there * start * (0.97 + 0.03 * Math.sin(shot.t * 2.1));
    lights.ring.value = there > 0.99 ? 0 : (1 - there) * (0.8 + 0.2 * Math.sin(shot.t * 1.3));
    follow(shot, dt);

    if (dt > 0 || !begun) {
      calm.uniforms.past.value = past.texture;
      calm.uniforms.dt.value = dt;
      calm.uniforms.fresh.value = begun ? 0 : 1;
      calm.draw(renderer, now);
      smear(renderer, now, half, near, 1);
      smear(renderer, near, mid[0], mid[1], 1.5);
      distance.draw(renderer, field);
      [past, now] = [now, past];
      begun = true;
    }
    emit.draw(renderer, half);
    smear(renderer, half, now, near, 1);
    smear(renderer, near, mid[0], mid[1], 1.2);
    smear(renderer, mid[1], wide[0], wide[1], 1.7);

    const u = show.uniforms;
    u.lens.value = shot.lens;
    u.line.value = shot.line;
    u.split.value = shot.split;
    u.dark.value = 0.75 + 0.25 * there;
    show.draw(renderer, out);
  };

  const rest = (): void => {
    begun = false;
    there = age = 0;
    alone = 9;
    linked.fill(0);
    for (const s of sparks) s.on = 0;
  };

  return {
    warm(renderer) {
      const out = small(16);
      run(renderer, { lens: near.texture, size: 16, t: 0, dt: 0.02, people: [], line: -2, split: -2, accent: '' }, out);
      out.dispose();
      rest();
    },
    run,
    rest,
  };
}
