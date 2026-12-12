/** Echo: whoever moves leaves see-through copies behind, each moment in its own colour of a sunset. */
import { HalfFloatType, RGFormat, UnsignedByteType, Vector2, Vector4, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import { MAX_PEOPLE } from '../people.ts';
import type { Person } from '../people.ts';
import type { Effect, Inputs, Shot } from './pass.ts';
import { Pass } from './pass.ts';

const GHOSTS = [1, 2, 3, 4];
/** Seconds between two copies. */
const STEP = 0.18;
const KEPT = 22;
/** Shorter than a camera picture, and long enough for KEPT of them to reach the last copy. */
const GAP = 0.034;

/** A moment to remember, as the mirror shows it: r the person, g how bright, times r. A little of the moment before stays in: no flicker at the edges, and fast arms get their blur. */
const remember = /* glsl */ `
  uniform sampler2D frame, fine, before; uniform float fresh; varying vec2 vUv;
  void main() {
    vec2 at = 1.0 - vUv;
    // A little rounder than the cut-out: its small teeth would show on a lit edge.
    float m = texture2D(fine, at).a * 2.0;
    for (int i = 0; i < 6; i++) m += texture2D(fine, at + vec2(cos(float(i) * 1.047), sin(float(i) * 1.047)) * 0.007).a;
    m = smoothstep(0.28, 0.72, m / 8.0);
    float l = sqrt(dot(texture2D(frame, at).rgb, vec3(0.3, 0.59, 0.11)));
    gl_FragColor = vec4(mix(texture2D(before, vUv).rg, vec2(m, m * l), fresh), 0.0, 1.0);
  }
`;

/** How far each copy stands out from the person now, around every point: thin slivers (a trembling edge, breathing) count as nothing. */
const apart = /* glsl */ `
  #define PEOPLE ${MAX_PEOPLE}
  uniform sampler2D live, g1, g2, g3, g4; uniform vec4 on, heads[PEOPLE], trunks[PEOPLE]; uniform float built[PEOPLE]; varying vec2 vUv;
  float lost(vec2 p) { return 1.0 - smoothstep(0.3, 0.8, texture2D(live, p * 0.5 + 0.5).r); }
  void main() {
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 12; i++) {
      float r = sqrt((float(i) + 0.5) / 12.0) * 0.024, a = float(i) * 2.39996;
      vec2 at = vUv + vec2(cos(a), sin(a)) * r;
      sum += max(vec4(texture2D(g1, at).r, texture2D(g2, at).r, texture2D(g3, at).r, texture2D(g4, at).r) - texture2D(live, at).r, 0.0);
    }
    // The cut-out may lose somebody for a moment: even then nothing is painted over a face or a chest.
    vec2 p = vUv * 2.0 - 1.0;
    float clear = 1.0;
    for (int i = 0; i < PEOPLE; i++) {
      vec4 h = heads[i], b = trunks[i];
      vec2 q = p - b.xy;
      float far = length(q - b.zw * clamp(dot(q, b.zw) / max(dot(b.zw, b.zw), 0.0001), 0.0, 1.25));
      float face = smoothstep(1.15, 0.85, length((p - h.xy) * vec2(1.25, 1.0)) / h.z) * lost(h.xy);
      // Holes are often on one side or at the belly only: the worst point counts. The head too: somebody in front may cover all the others.
      vec2 middle = b.xy + b.zw * 0.45, side = vec2(built[i] * 0.32, 0.0);
      float gone = max(max(lost(h.xy), max(lost(b.xy + b.zw * 0.25), lost(b.xy + b.zw * 0.6))), max(lost(b.xy + b.zw * 0.85), max(lost(middle + side), lost(middle - side))));
      float chest = smoothstep(1.2, 0.9, far / built[i]) * gone;
      float inside = max(face, chest);
      clear *= 1.0 - inside * h.w;
    }
    gl_FragColor = smoothstep(0.1, 0.34, sum / 12.0) * on * clear;
  }
`;

/** How deep inside each copy a point lies: 0.5 at its edge, 1 well inside. */
const depth = /* glsl */ `
  uniform sampler2D g1, g2, g3, g4; varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 16; i++) {
      float r = sqrt((float(i) + 0.5) / 16.0) * 0.045, a = float(i) * 2.39996;
      vec2 at = vUv + vec2(cos(a), sin(a)) * r;
      sum += vec4(texture2D(g1, at).r, texture2D(g2, at).r, texture2D(g3, at).r, texture2D(g4, at).r);
    }
    gl_FragColor = sum / 16.0;
  }
`;

/** The four copies, the oldest at the back: lit along the edge, thin as silk inside. Colour times alpha. */
const fan = /* glsl */ `
  uniform sampler2D g1, g2, g3, g4, apart, depth; varying vec2 vUv;
  vec4 over(vec4 under, vec2 g, float on, float deep, vec3 tone, vec3 low, float most) {
    float m = g.r, light = smoothstep(0.12, 0.85, g.g / max(m, 0.02));
    float edge = clamp(2.0 - deep * 2.0, 0.0, 1.0);
    vec3 c = mix(mix(tone, low, 0.2) * 0.75, tone, smoothstep(0.0, 0.6, vUv.y));
    c *= 0.3 + 0.95 * light + 0.5 * edge * edge;
    float line = 4.0 * m * (1.0 - m);
    c += tone * line * line * 0.5;
    float a = smoothstep(0.1, 0.6, m) * on * most * min(0.32 + 0.45 * light + 0.5 * edge, 1.0);
    return vec4(mix(under.rgb, c, a), a + under.a * (1.0 - a));
  }
  void main() {
    vec4 on = texture2D(apart, vUv), deep = texture2D(depth, vUv), c = vec4(0.0);
    const vec3 gold = vec3(1.0, 0.43, 0.03), orange = vec3(1.0, 0.16, 0.02), rose = vec3(0.92, 0.025, 0.17), plum = vec3(0.38, 0.03, 0.62), night = vec3(0.1, 0.05, 0.6);
    c = over(c, texture2D(g4, vUv).rg, on.a, deep.a, plum, night, 0.44);
    c = over(c, texture2D(g3, vUv).rg, on.b, deep.b, rose, plum, 0.56);
    c = over(c, texture2D(g2, vUv).rg, on.g, deep.g, orange, rose, 0.69);
    c = over(c, texture2D(g1, vUv).rg, on.r, deep.r, gold, orange, 0.82);
    gl_FragColor = c;
  }
`;

/** Soft light: the copies' colours in rgb, the person in a. First across, then up. */
const blur = /* glsl */ `
  uniform sampler2D fan, live; uniform vec2 way; varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    for (int i = -4; i <= 4; i++) {
      vec2 at = vUv + way * float(i);
      float w = exp(-float(i * i) * 0.14);
      sum += (way.x > 0.0 ? vec4(texture2D(fan, at).rgb, texture2D(live, at).r) : texture2D(fan, at)) * w;
    }
    gl_FragColor = sum * 0.2117;
  }
`;

const join = /* glsl */ `
  uniform sampler2D lens, fine, fan, glow; uniform float line, split, breath; varying vec2 vUv;
  void main() {
    vec4 here = texture2D(lens, vUv);
    vec2 p = vUv * 2.0 - 1.0;
    float show = smoothstep(line, line + 0.07, p.y) * smoothstep(split, split + 0.006, p.x);
    // The person of this very picture stays in front, untouched.
    float room = show * (1.0 - smoothstep(0.4, 0.82, texture2D(fine, 1.0 - vUv).a));
    vec4 g = texture2D(fan, vUv) * room, soft = texture2D(glow, vUv);
    float near = min(soft.a * 2.0, 1.0);
    vec3 light = soft.rgb * 0.34 + mix(vec3(1.0, 0.16, 0.2), vec3(1.0, 0.5, 0.14), vUv.y) * near * near * breath;
    light *= room;
    vec3 c = here.rgb * (1.0 - g.a) + g.rgb;
    c += light * (1.0 - 0.75 * min(c, 1.0));
    gl_FragColor = vec4(c, max(here.a, min(1.0, g.a * 1.6 + dot(light, vec3(1.2)))));
  }
`;

export function makeEcou(inputs: Inputs): Effect {
  const none = { value: null };
  const kept: WebGLRenderTarget[] = [];
  const times = new Float64Array(KEPT);
  let count = 0, last = 0, version = -1;
  const copies = () => ({ g1: { ...none }, g2: { ...none }, g3: { ...none }, g4: { ...none } });
  const on = new Vector4();
  const heads = Array.from({ length: MAX_PEOPLE }, () => new Vector4(0, 0, 1, 0));
  const trunks = Array.from({ length: MAX_PEOPLE }, () => new Vector4());
  const built = Array.from({ length: MAX_PEOPLE }, () => 1);
  const seen = new Float64Array(MAX_PEOPLE).fill(-9);
  const across = new Vector2(1.5 / 160, 0), up = new Vector2(0, 1.5 / 160);
  const remembers = new Pass(remember, { frame: inputs.frame, fine: { value: inputs.fine }, before: { value: null }, fresh: { value: 1 } });
  const aparts = new Pass(apart, { live: { value: null }, ...copies(), on: { value: on }, heads: { value: heads }, trunks: { value: trunks }, built: { value: built } });
  const fans = new Pass(fan, { ...copies(), apart: { value: null }, depth: { value: null } });
  const depths = new Pass(depth, copies());
  const blurs = new Pass(blur, { fan: { value: null }, live: { value: null }, way: { value: across } });
  const joins = new Pass(join, { lens: { value: null }, fine: { value: inputs.fine }, fan: { value: null }, glow: { value: null }, line: { value: 0 }, split: { value: -2 }, breath: { value: 0 } });
  let small: { apart: WebGLRenderTarget; depth: WebGLRenderTarget; fan: WebGLRenderTarget; half: WebGLRenderTarget; glow: WebGLRenderTarget } | null = null;

  const make = (size: number) => new WebGLRenderTarget(size, size, { depthBuffer: false, type: HalfFloatType });
  function targets() {
    if (small) return small;
    for (let i = 0; i < KEPT; i++) kept.push(new WebGLRenderTarget(512, 512, { depthBuffer: false, format: RGFormat, type: UnsignedByteType }));
    small = { apart: make(128), depth: make(128), fan: make(512), half: make(160), glow: make(160) };
    fans.uniforms.apart.value = small.apart.texture;
    fans.uniforms.depth.value = small.depth.texture;
    joins.uniforms.fan.value = small.fan.texture;
    joins.uniforms.glow.value = small.glow.texture;
    return small;
  }

  /** Keeps this camera picture and draws the copies anew; between two pictures they stand still, as the person does. */
  function step(renderer: WebGLRenderer, t: number, people: readonly Person[]): void {
    const s = targets();
    const gap = t - times[last];
    const next = count ? (last + 1) % KEPT : 0;
    remembers.uniforms.before.value = kept[count ? last : 1].texture;
    remembers.uniforms.fresh.value = count ? 1 - Math.exp(-gap / 0.045) : 1;
    remembers.draw(renderer, kept[next]);
    times[next] = t;
    last = next;
    count = Math.min(count + 1, KEPT);
    let back = 0;
    for (const k of GHOSTS) {
      const want = t - k * STEP;
      while (back < count - 1 && times[(last - back + KEPT) % KEPT] > want) back++;
      const at = (last - back + KEPT) % KEPT;
      aparts.uniforms[`g${k}`].value = depths.uniforms[`g${k}`].value = fans.uniforms[`g${k}`].value = kept[at].texture;
      // No picture that old yet, or one from long ago because the camera stood still: no copy.
      on.setComponent(k - 1, times[at] <= want + 0.03 && times[at] > want - 0.35 ? 1 : 0);
    }
    for (const q of people) {
      const i = q.slot;
      seen[i] = t - q.missing;
      heads[i].set(q.head.x, q.head.y, Math.max(0.01, q.head.r), 1);
      trunks[i].set(q.top[0], q.top[1], q.down[0], q.down[1]);
      // Sideways the shoulder line shrinks, the body does not.
      built[i] = Math.max(0.01, q.head.r * 1.4, Math.hypot(q.side[0], q.side[1]));
    }
    // Whoever the trackers just lost is kept clear for as long as their own copies last.
    for (let i = 0; i < MAX_PEOPLE; i++) heads[i].w = Math.min(1, Math.max(0, 1 - (t - seen[i])) * 4);
    aparts.uniforms.live.value = kept[last].texture;
    aparts.draw(renderer, s.apart);
    depths.draw(renderer, s.depth);
    fans.draw(renderer, s.fan);
    blurs.uniforms.live.value = kept[last].texture;
    blurs.uniforms.fan.value = s.fan.texture;
    blurs.uniforms.way.value = across;
    blurs.draw(renderer, s.half);
    blurs.uniforms.fan.value = s.half.texture;
    blurs.uniforms.way.value = up;
    blurs.draw(renderer, s.glow);
  }

  function rest(): void {
    count = last = 0;
    version = -1;
    seen.fill(-9);
  }

  return {
    warm(renderer) {
      step(renderer, 0, []);
      joins.draw(renderer, targets().half);
      rest();
    },
    run(renderer, shot: Shot, out) {
      const now = inputs.frame.value?.version ?? 0;
      // The clock went back or jumped: what is kept belongs to another moment.
      if (count && (shot.t < times[last] || shot.t - times[last] > 1.5)) rest();
      if (!count || (now !== version && shot.t - times[last] >= GAP)) {
        version = now;
        step(renderer, shot.t, shot.people);
      }
      const u = joins.uniforms;
      u.lens.value = shot.lens;
      u.line.value = shot.line;
      u.split.value = shot.split;
      u.breath.value = 0.2 + 0.08 * Math.sin(shot.t * 1.7);
      joins.draw(renderer, out);
    },
    rest,
  };
}
