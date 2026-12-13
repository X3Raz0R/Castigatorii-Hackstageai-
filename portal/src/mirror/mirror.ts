/**
 * The portal as a mirror that changes you. One flat picture carries the camera,
 * the new clothes and the new place; heads and products are real 3D in front.
 */
import {
  AdditiveBlending,
  BackSide,
  Color,
  CustomBlending,
  DataTexture,
  DirectionalLight,
  HalfFloatType,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OneFactor,
  PMREMGenerator,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SrcAlphaFactor,
  Texture,
  UnsignedByteType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
} from 'three';
import type { Group, MeshStandardMaterial, WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { NOISE } from '../worlds/kit.ts';
import { target } from '../worlds/world.ts';
import type { Eye, World } from '../worlds/world.ts';
import { Camera } from './camera.ts';
import { campaigns, custom, shirtSheet } from './campaigns.ts';
import type { BackKind, Campaign, HeadKind, ItemKind } from './campaigns.ts';
import { Dust } from './dust.ts';
import { Effects } from './effects.ts';
import { makeEyewear } from './eyewear.ts';
import type { Eyewear } from './eyewear.ts';
import { Calm, handsOf, MAX_PEOPLE, People, THEIR_HAND } from './people.ts';
import type { Person } from './people.ts';
import { makeHead, makeItem, studio, sunlight } from './props.ts';
import type { HeadProp } from './props.ts';
import type { Palm, Seen } from './types.ts';
import { makeWorn } from './worn.ts';
import type { Worn, WornKind } from './worn.ts';

const DISTANCE = 7;
/** The change from real to new, and the quicker one from one look to the next. */
const SCAN_S = 1.2;
const SWITCH_S = 0.85;
/** First you see yourself as you are. */
const FIRST_LOOK_S = 0.5;
const LOOKBOOK_S = 5;
/** A hand read by the hand model counts for this long; after that the hand is guessed from the body and the skin again. */
const HAND_FRESH_S = 0.25;
const WARM = new Color('#ffe9c2');
const MIST = new Color('#ffeed8');

/** The light of the places people are sent to: on them and on their props. `level`: how bright a person is there. */
const PLACES: Partial<Record<BackKind, { person: string; level: number; sun: string; power: number; from: [number, number, number]; sky: string; ground: string }>> = {
  tokyo: { person: '#ffe0c0', level: 0.44, sun: '#ffc07a', power: 2.2, from: [-3, 1.5, 2.5], sky: '#8f86a8', ground: '#7a4a24' },
  planet: { person: '#ffdfc4', level: 0.56, sun: '#ffd0a0', power: 3, from: [-2.5, 2.5, 3], sky: '#ffb98a', ground: '#a8431c' },
  dim: { person: '#fff4ea', level: 0.5, sun: '#fff0e2', power: 2.2, from: [-2, 3, 3], sky: '#b7a6c4', ground: '#2a1c26' },
};

const flat = /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }`;

/** Pictures worked out once per camera picture; all of them lie like the camera's picture does. */
const asFrame = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** The tracker's cut-out is small and soft: the picture's own edges tell it where cloth, skin and hair really end. */
const refine = /* glsl */ `
  uniform sampler2D frame, mask; varying vec2 vUv;
  void main() {
    vec3 here = sqrt(texture2D(frame, vUv).rgb);
    vec4 sum = texture2D(mask, vUv) * 0.5;
    float all = 0.5;
    for (int i = 0; i < 30; i++) {
      float r = sqrt((float(i) + 0.5) / 30.0), a = float(i) * 2.39996;
      vec2 at = vUv + vec2(cos(a), sin(a)) * r * 0.021;
      vec3 d = sqrt(texture2D(frame, at).rgb) - here;
      float w = exp(-dot(d, d) * 130.0 - r * r * 1.6);
      sum += texture2D(mask, at) * w;
      all += w;
    }
    gl_FragColor = sum / all;
  }
`;

/** The cloth's own colour without its folds, and in alpha how much cloth there is around. */
const smooth = /* glsl */ `
  uniform sampler2D frame, mask; varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    float all = 0.0;
    for (int i = 0; i < 40; i++) {
      float r = sqrt((float(i) + 0.5) / 40.0), a = float(i) * 2.39996;
      vec2 at = vUv + vec2(cos(a), sin(a)) * r * 0.03;
      float w = exp(-r * r * 1.5), c = smoothstep(0.5, 0.9, texture2D(mask, at).r);
      sum += vec4(sqrt(texture2D(frame, at).rgb), 1.0) * c * w;
      all += w;
    }
    gl_FragColor = sum / all;
  }
`;

/** The room without the people in it; its smaller copies fill the holes. */
const empty = /* glsl */ `
  uniform sampler2D frame, mask; varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 at = vUv + (vec2(i & 1, i >> 1) - 0.5) / 256.0;
      float near = 0.0;
      for (int k = 0; k < 6; k++) near = max(near, texture2D(mask, at + vec2(cos(float(k) * 1.047), sin(float(k) * 1.047)) * 0.011).a);
      sum += vec4(texture2D(frame, at).rgb, 1.0) * (1.0 - smoothstep(0.06, 0.3, near));
    }
    gl_FragColor = sum * 0.25;
  }
`;

/** Sixteen patches of the picture, read back now and then: how bright the room is, what colour, from which side. */
const meter = /* glsl */ `
  uniform sampler2D frame; varying vec2 vUv;
  void main() {
    vec3 c = vec3(0.0);
    for (int i = 0; i < 49; i++) c += texture2D(frame, vUv + (vec2(i % 7, i / 7) / 6.0 - 0.5) * 0.24).rgb;
    gl_FragColor = vec4(sqrt(c / 49.0), 1.0);
  }
`;

/** One line of shader for each person: graphics cards do not like numbered lists that travel between the two shaders. */
const each = (line: (i: number) => string): string => Array.from({ length: MAX_PEOPLE }, (_, i) => line(i)).join('\n  ');

const bodies = /* glsl */ `
  #define PEOPLE ${MAX_PEOPLE}
  uniform vec4 bodyA[PEOPLE]; // shoulders' middle, half the shoulder line
  uniform vec4 bodyB[PEOPLE]; // way down to the hips, light of the cloth, how far the shirt is put on
`;

/** The colours of each person's shirt and trousers are looked up once per corner, not per dot. */
const pictureCorners = /* glsl */ `
  ${bodies}
  uniform sampler2D cloth;
  varying vec2 vP;
  ${each((i) => `varying vec4 vShirt${i}, vLegs${i};`)}
  vec4 at(int i, float x, float y) {
    vec2 p = bodyA[i].xy + bodyA[i].zw * x + bodyB[i].xy * y;
    return abs(p.x) < 1.0 && abs(p.y) < 1.0 ? textureLod(cloth, 0.5 - p * 0.5, 0.0) : vec4(0.0);
  }
  void main() {
    vP = position.xy;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
    vec4 shirts[PEOPLE], legs[PEOPLE];
    for (int i = 0; i < PEOPLE; i++) {
      vec4 a = at(i, -0.4, 0.35) + at(i, 0.4, 0.35) + at(i, 0.0, 0.5) + at(i, -0.35, 0.7) + at(i, 0.35, 0.7);
      vec4 b = at(i, -0.42, 1.3) + at(i, 0.42, 1.3) + at(i, -0.42, 1.5) + at(i, 0.42, 1.5);
      shirts[i] = vec4(a.rgb / max(a.a, 0.05), a.a / 5.0);
      legs[i] = vec4(b.rgb / max(b.a, 0.05), b.a / 4.0);
    }
    ${each((i) => `vShirt${i} = shirts[${i}]; vLegs${i} = legs[${i}];`)}
  }
`;

const picture = /* glsl */ `
  ${bodies}
  #define HANDS ${MAX_PEOPLE * 2}
  uniform sampler2D frame, fine, cloth, room, shirts, back, old;
  uniform vec4 heads[PEOPLE]; // middle, size, how much of it is there
  uniform vec4 grips[HANDS]; // the product, its size, how much of it is there
  uniform float hasFrame, hasMask, hasShirts, hasOld, silk, backOn, dim, inside, spots, line, scan, look, now;
  uniform vec3 accent, key, roomLight;
  varying vec2 vP;
  ${each((i) => `varying vec4 vShirt${i}, vLegs${i};`)}
  const vec3 EYE = vec3(0.3, 0.59, 0.11);
  ${NOISE}

  vec3 film(vec3 c) { c *= 0.8; return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
  /** The room behind the people, from its smaller copies where somebody stands in front. */
  vec3 behind(vec2 uv, float from) {
    vec4 f = vec4(0.0);
    for (int i = 0; i < 6; i++) {
      float lod = from + float(i);
      vec2 e = vec2(0.6, 0.25) * exp2(lod) / 256.0;
      vec4 c = textureLod(room, uv + e, lod) + textureLod(room, uv - e, lod) + textureLod(room, uv + vec2(-e.y, e.x), lod) + textureLod(room, uv + vec2(e.y, -e.x), lod);
      f += (1.0 - f.a) * c * 0.25;
    }
    return f.rgb / max(f.a, 1e-3);
  }

  void main() {
    // The line of the change: what lies under it bends like behind a wet glass.
    float d = vP.y - line - 0.006 * sin(vP.x * 9.0 + now * 7.0) - 0.004 * sin(vP.x * 23.0 - now * 11.0);
    float busy = scan < 1.0 ? 1.0 : 0.0;
    vec2 p = vP + vec2(0.35 * sin(vP.x * 31.0 + now * 9.0), 1.0) * busy * 0.016 * sin(d * 70.0) * exp(-abs(d) * 26.0);
    vec2 uv = 0.5 - p * 0.5;
    vec3 real = texture2D(frame, uv).rgb;
    vec3 col = real;
    vec4 m = texture2D(fine, uv) * hasMask;
    float person = smoothstep(0.36, 0.64, m.a);

    // Real hair around a new head gives way to the room.
    float bald = 0.0, shade = 0.0, pad = 0.0, bowl = 0.0;
    for (int i = 0; i < PEOPLE; i++) {
      vec4 h = heads[i];
      if (h.w <= 0.0) continue;
      vec2 q = (p - h.xy) / h.z;
      float r = length(q);
      bald = max(bald, h.w * smoothstep(2.1, 1.5, r) * smoothstep(-0.8, -0.2, q.y) * smoothstep(0.1, 0.35, m.b + 0.5 * smoothstep(0.5, 0.1, m.g + m.r) * step(r, 1.25)));
      // What sits on the shoulders keeps the light from the neck.
      vec2 s = (q - vec2(0.06, -1.02)) / vec2(0.85, 0.5);
      shade = max(shade, h.w * exp(-dot(s, s) * 1.3));
      float open = r / 0.79;
      pad = max(pad, h.w * inside * smoothstep(1.06, 1.0, open));
      bowl = max(bowl, h.w * inside * smoothstep(1.06, 1.0, open) * smoothstep(0.55, 1.05, open + q.y * 0.15));
    }
    bald *= hasMask;
    float kept = person * (1.0 - bald);

    vec3 wall = vec3(0.0);
    vec3 spill = vec3(0.0);
    if (bald > 0.0 || backOn > 0.0 || dim > 0.0) wall = behind(uv, dim > 0.0 ? 2.6 : 1.0);
    // The edge of hair and cloth carries the old room's colour: take it out before a new place comes.
    vec3 clean = mix(real, max((real - (1.0 - person) * wall) / max(person, 0.3), 0.0), (backOn + dim > 0.0 ? 1.0 : 0.0) * step(0.02, person));
    float rim = kept * smoothstep(0.02, 0.5, textureLod(room, uv, 3.2).a);

    if (backOn > 0.0) {
      vec2 at = vP * 0.5 + 0.5;
      vec3 place = film(texture2D(back, at).rgb);
      vec3 near = film(textureLod(back, at, 5.0).rgb * 1.3);
      col = clean * key * (0.82 + 0.5 * near);
      // The light of the place wraps round the shoulders.
      col += rim * near * (0.35 + 0.8 * dot(clean, EYE));
      col = mix(place, col, kept);
    } else if (dim > 0.0) {
      float g = dot(wall, EYE);
      vec2 c = vP - vec2(0.0, 0.12);
      float halo = exp(-2.6 * dot(c, c)) * (0.85 + 0.15 * sin(now * 0.7));
      vec3 night = accent * (0.015 + 0.2 * halo * halo + 0.045 * halo);
      night += mix(wall, accent * g, 0.75) * 0.07 + mix(wall, accent, 0.3) * pow(g, 3.0) * 0.22;
      night *= 1.0 - 0.55 * smoothstep(0.45, 1.05, length(vP));
      night += (h21(gl_FragCoord.xy) - 0.5) * 0.006;
      col = clean * key;
      col += rim * accent * (0.1 + 1.1 * dot(clean, EYE));
      col = mix(night, col, kept);
    } else col = mix(col, wall, bald);

    if (hasShirts > 0.0 && m.r > 0.25) {
      vec4 cl = texture2D(cloth, uv);
      vec3 mean = cl.rgb / max(cl.a, 0.02);
      vec3 dot_ = sqrt(real);
      float best = 1e3, light = 0.5, on = 0.0, column = 0.0;
      vec2 at = vec2(0.0);
      vec4 shirt = vec4(0.0), legs = vec4(0.0);
      vec4 shirtOf[PEOPLE], legsOf[PEOPLE];
      ${each((i) => `shirtOf[${i}] = vShirt${i}; legsOf[${i}] = vLegs${i};`)}
      for (int i = 0; i < PEOPLE; i++) {
        vec4 A = bodyA[i], B = bodyB[i];
        float det = A.z * B.y - A.w * B.x;
        if (B.w <= 0.0 || abs(det) < 1e-5) continue;
        vec2 v = p - A.xy;
        // -1..1 over the shoulders, 0..1 down to the hips
        vec2 q = vec2(v.x * B.y - v.y * B.x, A.z * v.y - A.w * v.x) / det;
        // Where two people touch, the colour of the cloth says whose it is.
        float away = length(vec2(q.x / 1.7, q.y - 0.45)) + min(distance(mean, shirtOf[i].rgb), 0.5) * 0.9 * smoothstep(0.1, 0.4, shirtOf[i].a);
        if (away < best) { best = away; at = q; light = B.z; on = B.w; column = float(i); shirt = shirtOf[i]; legs = legsOf[i]; }
      }
      // Trousers have a colour of their own, or else begin at the hips.
      float apart = smoothstep(0.1, 0.2, distance(shirt.rgb, legs.rgb)) * step(0.3, legs.a) * step(0.2, shirt.a);
      vec3 tone = mix(mean, dot_, 0.4);
      float leg = smoothstep(-0.03, 0.05, distance(tone, shirt.rgb) - distance(tone, legs.rgb)) * smoothstep(0.62, 0.8, at.y);
      float below = mix(smoothstep(0.93, 0.97, at.y + 0.05 * at.x * at.x), max(leg, smoothstep(1.2, 1.26, at.y)), apart);
      float worn = smoothstep(0.44, 0.6, m.r) * smoothstep(2.1, 1.8, best) * (1.0 - below);

      // Folds push the print aside and shade it; the old shirt's own colours stay out of it.
      vec2 e = vec2(0.011, 0.005);
      float here = dot(dot_, EYE), flatness = dot(mean, EYE);
      vec4 side = vec4(dot(sqrt(texture2D(frame, uv + e).rgb), EYE), dot(sqrt(texture2D(frame, uv - e).rgb), EYE), dot(sqrt(texture2D(frame, uv + vec2(e.x, -e.y)).rgb), EYE), dot(sqrt(texture2D(frame, uv + vec2(-e.x, e.y)).rgb), EYE));
      vec4 tall = vec4(dot(sqrt(texture2D(frame, uv + e.yx).rgb), EYE), dot(sqrt(texture2D(frame, uv - e.yx).rgb), EYE), dot(sqrt(texture2D(frame, uv + vec2(-e.y, e.x)).rgb), EYE), dot(sqrt(texture2D(frame, uv + vec2(e.y, -e.x)).rgb), EYE));
      vec2 slope = 0.5 * vec2(side.x - side.y + side.z - side.w, tall.x - tall.y + tall.z - tall.w);
      slope = clamp(slope / (flatness + 0.2), -0.4, 0.4);
      vec2 s = vec2(at.x * (1.0 + 0.06 * at.x * at.x) / 2.55 + 0.5, (at.y + 0.22) / 1.36) + vec2(-slope.x, slope.y) * 0.014;
      s = clamp(s, 0.004, 0.996);
      float next = mod(floor(look) + column, 4.0);
      float wipe = fract(look) * 1.35 - 0.1;
      float pick = look > 0.0 && s.y > wipe ? mod(next + 3.0, 4.0) : next;
      vec2 sheet = vec2((pick + s.x) * 0.25, 1.0 - s.y);
      vec2 step_ = vec2(0.25 / 2.55 / max(length(bodyA[int(column)].zw), 0.02), 1.0 / 1.36 / max(length(bodyB[int(column)].xy), 0.02)) * 0.0018;
      vec3 ink = textureGrad(shirts, sheet, vec2(step_.x, 0.0), vec2(0.0, step_.y)).rgb;
      float fold = clamp(log((here + 0.05) / (flatness + 0.05)), -0.7, 0.5);
      float form = clamp(pow((flatness + 0.08) / (light + 0.08), 0.7), 0.6, 1.25);
      vec3 worked = ink * exp(fold * 1.7 * silk) * form * roomLight;
      worked += max(fold - 0.1, 0.0) * 0.35 * (silk - 0.75) * roomLight;
      // A thin shadow where the cloth ends.
      worked *= 0.72 + 0.28 * smoothstep(0.5, 0.95, m.r);
      if (backOn + dim > 0.0) worked = worked * mix(vec3(1.0), key, 0.75) + rim * accent * 0.12;
      if (look > 0.0) worked += accent * exp(-pow((s.y - wipe) * 34.0, 2.0));
      // Someone new is dressed from the collar down.
      float hem = on * 1.6 - 0.35;
      worn *= smoothstep(0.0, 0.04, hem - at.y);
      worked += accent * 1.5 * exp(-abs(hem - at.y) * 26.0) * step(on, 0.999);
      col = mix(col, worked, worn * kept);
    }

    if (inside > 0.0) {
      vec3 lining = mix(vec3(0.05, 0.035, 0.03), accent * 0.1, 0.4) * (0.6 + 0.5 * smoothstep(-0.6, 0.7, vP.y));
      col = mix(col, lining, pad * (1.0 - kept));
      col *= 1.0 - 0.62 * bowl;
    }
    col *= 1.0 - 0.55 * shade * kept;

    if (spots > 0.0) {
      // A mirror ball throws its tiles round the room.
      for (int i = 0; i < PEOPLE; i++) {
        vec4 h = heads[i];
        if (h.w <= 0.0) continue;
        vec2 q = vP - h.xy;
        vec3 way = normalize(vec3(q, 0.5 - 0.2 * person));
        float lat = asin(way.y) * 7.0;
        float row = floor(lat);
        float many = max(4.0, floor(26.0 * cos((row + 0.5) / 7.0)));
        float lon = (atan(way.x, way.z) / 6.2832 + now * 0.028 + float(i) * 0.31) * many;
        vec2 f = vec2(fract(lon), fract(lat)) - 0.5;
        float pickOne = h21(vec2(mod(floor(lon), many), row + 20.0 + float(i) * 9.0));
        float spot = smoothstep(0.36, 0.14, length(f * vec2(1.0, 0.8))) * step(0.3, pickOne) * (0.5 + 0.5 * sin(now * 2.0 + pickOne * 40.0) * 0.6);
        vec3 tint = pickOne < 0.5 ? vec3(1.0, 0.35, 0.72) : pickOne < 0.68 ? vec3(0.3, 0.75, 1.0) : pickOne < 0.84 ? vec3(1.0, 0.75, 0.3) : vec3(0.95);
        float far = h.w * exp(-dot(q, q) * 0.9);
        col += spot * far * tint * mix(vec3(0.1), col * 2.2 + 0.07, person);
      }
    }

    for (int i = 0; i < HANDS; i++) {
      vec4 g = grips[i];
      if (g.w <= 0.0) continue;
      vec2 q = (vP - g.xy) / g.z;
      col *= 1.0 - 0.4 * g.w * exp(-dot(q - vec2(0.1, -0.1), q - vec2(0.1, -0.1)) * 9.0) * (0.35 + 0.65 * person);
    }

    // Above the line everything is new, under it the mirror still shows what was.
    float done = smoothstep(-0.004, 0.004, d);
    vec3 was = mix(real, texture2D(old, p * 0.5 + 0.5).rgb, hasOld);
    col = mix(was, col, done);
    if (busy > 0.0) {
      float power = mix(1.0, 0.6, hasOld);
      vec3 hot = mix(accent, vec3(1.0, 0.97, 0.92), 0.75);
      float core = exp(-abs(d) * 260.0), glow = exp(-abs(d) * 20.0);
      float trail = exp(-max(d, 0.0) * 5.0) * done;
      float thread = pow(vnoise(vec2(vP.x * 64.0, now * 2.5 + vP.y * 1.5)), 4.0);
      float contour = m.a * (1.0 - m.a) * 4.0;
      vec2 cell = floor(vP * 110.0);
      float dust = step(0.94, h21(cell + floor(now * 14.0))) * smoothstep(0.5, 0.1, length(fract(vP * 110.0) - 0.5));
      col += power * (hot * core * 2.4 + mix(accent, hot, 0.25) * glow * 0.5 + accent * trail * (0.12 + thread * 0.8) + hot * trail * (contour * 0.9 + dust * person * 1.2));
    }
    // Alpha 0: the camera saw this, or cloth that already carries its grain.
    gl_FragColor = vec4(mix(vec3(0.012, 0.009, 0.011), col, hasFrame), 0.0);
  }
`;

/** Covers everything left of the split with the untouched picture. */
const half = /* glsl */ `
  uniform sampler2D frame; uniform float split, hasFrame;
  varying vec2 vP;
  void main() {
    float w = fwidth(vP.x), d = vP.x - split;
    if (d > 0.012) discard;
    vec3 c = texture2D(frame, vec2(0.5 - vP.x * 0.5, 0.5 - vP.y * 0.5)).rgb * hasFrame;
    float line = smoothstep(0.0019 + w, 0.0019, abs(d));
    // Right of the line only its thin shadow, left of it the camera's picture as it came.
    float a = d < 0.0 ? 1.0 : max(line, 0.35 * exp(-d * 420.0));
    gl_FragColor = vec4(d < 0.0 ? mix(c, vec3(1.0, 0.97, 0.94), line) : vec3(1.0, 0.97, 0.94) * line, a);
  }
`;

/**
 * What was added goes through the same lens as the rest: as soft as the camera, with its
 * grain, its greyish blacks and its highlights that give in. `lens` carries in alpha what
 * is added (1) and what the camera saw (0).
 */
const finish = /* glsl */ `
  uniform sampler2D lens; uniform float size, now, split; uniform vec3 veil;
  varying vec2 vP;
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() {
    vec2 uv = vP * 0.5 + 0.5;
    vec4 here = texture2D(lens, uv);
    vec3 c = here.rgb;
    if (vP.x > split) {
      vec4 soft = here * 0.24;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7854 + 0.39;
        soft += texture2D(lens, uv + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 0.0017 : 0.0009)) * 0.095;
      }
      float added = smoothstep(0.02, 0.6, soft.a);
      vec3 p = soft.rgb;
      p = mix(vec3(dot(p, vec3(0.3, 0.59, 0.11))), p, 0.9);
      p = p * 0.96 / (1.0 + max(p - 0.55, 0.0) * 0.55) + veil * 0.028;
      // Two sizes of grain, as a small sensor and its video coding leave them.
      vec2 cell = gl_FragCoord.xy / max(size / 620.0, 1.0);
      float grain = h21(floor(cell) + floor(now * 24.0) * 17.0) - 0.5 + (h21(floor(cell * 0.45) + floor(now * 24.0) * 31.0) - 0.5) * 0.7;
      p += grain * 0.05 * sqrt(max(p, 0.0)) * (1.0 - 0.6 * p);
      c = mix(c, max(p, 0.0), added);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** The room all round, as far as the camera knows it: what shiny things reflect. */
const around = /* glsl */ `
  uniform sampler2D frame; varying vec3 way;
  void main() {
    vec3 d = normalize(way);
    gl_FragColor = vec4(texture2D(frame, vec2(0.5 - d.x * 0.48, 0.5 - d.y * 0.48)).rgb * 1.15, 1.0);
  }
`;

/** Draws one shader into one small picture. */
class Step {
  readonly out: WebGLRenderTarget;
  private readonly quad: FullScreenQuad;

  constructor(size: number, shader: string, frame: { value: Texture | null }, mask: Texture, float = false, smaller = false) {
    this.out = new WebGLRenderTarget(size, size, { depthBuffer: false, type: float ? HalfFloatType : UnsignedByteType });
    this.out.texture.generateMipmaps = smaller;
    if (smaller) this.out.texture.minFilter = LinearMipmapLinearFilter;
    this.quad = new FullScreenQuad(
      new ShaderMaterial({ vertexShader: asFrame, fragmentShader: shader, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { frame, mask: { value: mask } } }),
    );
  }

  run(renderer: WebGLRenderer): void {
    renderer.setRenderTarget(this.out);
    this.quad.render(renderer);
  }
}

/** What a sponsor would get in a report. Only numbers: no picture is ever kept. */
export interface Counts {
  people: number;
  /** Seconds in front of the portal, all people together. */
  seconds: number;
  raised: number;
}

export class Mirror implements World {
  /** The finished picture. Everything is put together in `inner` first. */
  readonly scene = new Scene();
  private readonly inner = new Scene();
  private readonly finish: Mesh<PlaneGeometry, ShaderMaterial>;
  private lens: WebGLRenderTarget | null = null;
  private size = 1024;
  private readonly effects: Effects;
  private effected: WebGLRenderTarget | null = null;
  /** The look on the glass; `campaign` is already the next one while the old picture is put aside. */
  private shown: Campaign = campaigns[0];
  private sinceDrawn = 0;
  readonly camera = new PerspectiveCamera((Math.atan(1 / DISTANCE) * 360) / Math.PI, 1, 1, 30);
  readonly toned = false;
  glow: [number, number, number] = [0.3, 0.25, 0.25];
  readonly cam = new Camera();
  /** Left of this the picture stays real, -1..1; null: all changed. */
  split: number | null = null;
  readonly counts = new Map<string, Counts>();
  /** The untouched picture, for the second ring. */
  onFrame: ((frame: ImageBitmap) => void) | null = null;
  trackMs = 0;

  private readonly people = new People();
  private readonly frame = { value: new Texture() as Texture | null };
  private bitmap: ImageBitmap | null = null;
  lastSeen = 0;
  private readonly mask = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat);
  private readonly wall: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly half: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly steps: Step[];
  private readonly meter: Step;
  private readonly heads = new Map<string, HeadProp>();
  private readonly shades = new Map<number, Eyewear>();
  private readonly worn = new Map<string, Worn>();
  private readonly items = new Map<string, Group>();
  private readonly held = new Map<string, { up: number; since: number; spray: number; lean: number; x: number; y: number }>();
  /** `lean` only when the hand model read this hand. */
  private readonly palms = new Map<string, { x: number; y: number; skin: number; lean?: number }>();
  /** Hands the hand model gave to a person and side, from its newest reading. */
  private tracked = new Map<string, { x: Calm; y: Calm; lean: number; at: number; theirs: boolean }>();
  private handsRead: Palm[] | null = null;
  private handsLate = 9;
  private readonly moves = new Map<string, { x: number; y: number; speed: number }>();
  private readonly dust = new Dust();
  private readonly sun = new DirectionalLight('#fff1e0', 2.1);
  private readonly sky = new HemisphereLight('#fff4ea', '#5a3f48', 0.9);
  private readonly backs: Partial<Record<BackKind, World>>;
  private backTarget: WebGLRenderTarget | null = null;
  /** The last look, kept as a picture while the next one is drawn down over it. */
  private old: WebGLRenderTarget | null = null;
  private party: Texture | null = null;
  private reflection: WebGLRenderTarget | null = null;
  private reflected = -1;
  private reflectedRoom = false;
  private keepOld: 'no' | 'ask' | 'now' = 'no';
  private fresh = false;
  private metering = false;
  private meterAt = 0;
  /** The room as the camera sees it: brightness 0..1, colour around 1, and where the light stands. */
  private readonly room = { level: 0.5, tint: new Color(1, 1, 1), x: -0.3, y: 0.6 };
  private readonly seenRoom = { level: 0.5, tint: new Color(1, 1, 1), x: -0.3, y: 0.6 };
  private lettersReady = false;
  private readonly sheetsToDraw = [...campaigns];
  /** Everything 3D is cut along the line of the change. */
  private readonly cut = new Plane(new Vector3(0, 1, 0), 9);
  private index = 0;
  private scan = 0;
  private hold0 = 0;
  private look = 0;
  private t = 0;
  private readonly eye: Eye = { x: 0, y: 0 };

  constructor(backs: Partial<Record<BackKind, World>>) {
    this.backs = backs;
    this.camera.position.z = DISTANCE;
    const tex = this.frame.value!;
    tex.colorSpace = SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = LinearFilter;
    tex.flipY = false;
    this.mask.magFilter = this.mask.minFilter = LinearFilter;
    const many = (n: number): Vector4[] => Array.from({ length: n }, () => new Vector4());
    const number = (value: number): { value: number } => ({ value });
    const hasFrame = number(0);
    const fine = new Step(768, refine, this.frame, this.mask);
    const cloth = new Step(256, smooth, this.frame, this.mask, true);
    const room = new Step(256, empty, this.frame, this.mask, true, true);
    this.steps = [fine, cloth, room];
    this.effects = new Effects(this.frame, fine.out.texture);
    this.meter = new Step(4, meter, this.frame, this.mask);
    const grips = { value: many(MAX_PEOPLE * 2) };
    const key = { value: new Color(1, 1, 1) };
    this.wall = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        vertexShader: pictureCorners,
        fragmentShader: picture,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          frame: this.frame,
          fine: { value: fine.out.texture },
          cloth: { value: cloth.out.texture },
          room: { value: room.out.texture },
          shirts: { value: null },
          back: { value: null },
          old: { value: null },
          bodyA: { value: many(MAX_PEOPLE) },
          bodyB: { value: many(MAX_PEOPLE) },
          heads: { value: many(MAX_PEOPLE) },
          grips,
          accent: { value: new Color() },
          key,
          roomLight: { value: new Color(1, 1, 1) },
          hasFrame,
          hasMask: number(0),
          hasShirts: number(0),
          hasOld: number(0),
          silk: number(1),
          backOn: number(0),
          dim: number(0),
          inside: number(0),
          spots: number(0),
          line: number(2),
          scan: number(0),
          look: number(0),
          now: number(0),
        },
      }),
    );
    this.wall.renderOrder = -10;
    const over = (shader: string, uniforms: ShaderMaterial['uniforms'], order: number): Mesh<PlaneGeometry, ShaderMaterial> => {
      const m = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader: flat, fragmentShader: shader, transparent: true, depthTest: false, depthWrite: false, uniforms }));
      m.renderOrder = order;
      return m;
    };
    this.half = over(half, { frame: this.frame, split: number(-2), hasFrame }, 50);
    for (const m of [this.wall, this.half]) m.frustumCulled = false;
    this.inner.add(this.wall, this.half, this.dust.points, this.sun, this.sky);
    this.finish = over(finish, { lens: { value: null }, size: number(1024), now: number(0), split: number(-2), veil: { value: new Color() } }, 0);
    this.finish.material.transparent = false;
    this.finish.frustumCulled = false;
    this.scene.add(this.finish);
    this.scene.onBeforeRender = (renderer, _scene, _camera, target) => void (this.size = (target as unknown as WebGLRenderTarget | null)?.height ?? renderer.domElement.height);
    this.inner.onBeforeRender = (renderer, _scene, _camera, target) => {
      const gl = renderer as WebGLRenderer;
      gl.clippingPlanes = [this.cut];
      this.dust.points.material.uniforms.px.value = ((target as unknown as WebGLRenderTarget | null)?.height ?? gl.domElement.height) / 2;
    };
    this.inner.onAfterRender = (renderer) => void ((renderer as WebGLRenderer).clippingPlanes = []);
    this.cam.onSeen = (seen) => this.take(seen);
    // Names on shirts and products wait for their letters.
    void Promise.all(['400', '600', '700', '800', '900'].map((w) => document.fonts.load(`${w} 40px 'Unbounded Variable'`, 'Aă'))).finally(() => {
      this.lettersReady = true;
      for (const item of this.items.values()) (item.userData.paint as (own: boolean) => void)(false);
    });
  }

  get campaign(): Campaign {
    return campaigns[this.index];
  }

  /** The camera still sends pictures. */
  private get live(): boolean {
    return this.lastSeen > 0 && performance.now() - this.lastSeen < 5000;
  }

  /** People in front right now. */
  get present(): number {
    return this.people.list.length;
  }

  /** Somebody holds a hand up. */
  get raised(): boolean {
    return this.people.list.some((p) => p.hands.some((h) => h.up));
  }

  get tally(): Counts {
    let c = this.counts.get(this.campaign.id);
    if (!c) this.counts.set(this.campaign.id, (c = { people: 0, seconds: 0, raised: 0 }));
    return c;
  }

  choose(step: number): void {
    if (step % campaigns.length === 0) return;
    this.index = (this.index + step + campaigns.length) % campaigns.length;
    if (this.scan > 0) this.keepOld = 'ask';
  }

  pick(id: string): void {
    const i = campaigns.findIndex((c) => c.id === id);
    if (i >= 0) this.choose(i - this.index);
  }

  /** The juror's brand changed: its shirt and its can are drawn again. */
  rebrand(): void {
    const own = campaigns.find((c) => c.id === 'brand')!;
    own.title = custom.name || 'Brandul tău';
    own.accent = custom.color;
    shirtSheet(own, true);
    this.held.clear();
  }

  private take(seen: Seen): void {
    const now = performance.now();
    const dt = this.lastSeen ? Math.min(0.2, (now - this.lastSeen) / 1000) : 0.03;
    this.lastSeen = now;
    this.trackMs = seen.ms;
    const tex = this.frame.value!;
    if (this.bitmap && this.bitmap.width !== seen.frame.width) tex.dispose();
    tex.image = seen.frame;
    tex.needsUpdate = true;
    this.bitmap?.close();
    this.bitmap = seen.frame;
    this.fresh = true;
    if (seen.mask) {
      if (this.mask.image.width !== seen.maskSize) this.mask.dispose();
      this.mask.image = { data: seen.mask, width: seen.maskSize, height: seen.maskSize };
      this.mask.needsUpdate = true;
    }
    const before = new Set(this.people.list.map((p) => p.id));
    const list = this.people.update(seen.bodies, seen.faces, dt);
    for (const p of list) if (!before.has(p.id)) this.tally.people++;
    this.handsLate = seen.handsLate;
    if (seen.hands !== this.handsRead) this.read(seen.hands, now / 1000 - seen.handsLate);
    for (const p of list) for (const i of [0, 1]) this.feel(p, i);
    this.tally.seconds += list.length * dt;
    this.onFrame?.(seen.frame);
  }

  /** Gives each hand the hand model found to its person and side, and follows it calmly from reading to reading. */
  private read(hands: Palm[], at: number): void {
    this.handsRead = hands;
    const found = hands.map((h) => ({ x: 1 - 2 * h.x, y: 1 - 2 * h.y, lean: Math.atan2(-h.dx, -h.dy) }));
    const people = this.people.list;
    const who = handsOf(found, people.map((p) => ({ hands: p.hands, width: Math.hypot(...p.side) * 2 })));
    const was = this.tracked;
    this.tracked = new Map();
    people.forEach((p, n) =>
      who[n].forEach((h, side) => {
        const key = `${p.slot}${side}`;
        if (h === THEIR_HAND) this.tracked.set(key, { x: new Calm(), y: new Calm(), lean: 0, at, theirs: true });
        if (h < 0) return;
        const old = was.get(key);
        const g = old && !old.theirs ? old : { x: new Calm(2.4, 12), y: new Calm(2.4, 12), lean: 0, at, theirs: false };
        const dt = at - g.at;
        g.x.to(found[h].x, dt);
        g.y.to(found[h].y, dt);
        g.lean = found[h].lean;
        g.at = at;
        this.tracked.set(key, g);
      }),
    );
  }

  /**
   * Where the hand really is in this very picture: the skeleton comes late and guesses hands it cannot see,
   * but the cut-out belongs to the picture. Moves from the guess to the skin around it, face and neck left out.
   */
  private feel(p: Person, side: number): void {
    const { data, width } = this.mask.image as { data: Uint8Array; width: number };
    const h = p.hands[side];
    const key = `${p.slot}${side}`;
    const spot = this.palms.get(key) ?? { x: h.x, y: h.y, skin: 0 };
    this.palms.set(key, spot);
    spot.lean = undefined;
    const g = this.handsLate < HAND_FRESH_S ? this.tracked.get(key) : undefined;
    if (g && h.up) {
      // The hand model saw it: no need to look for skin. Or saw it on someone else: then it is not this hand.
      if (g.theirs) return void (spot.skin = 0);
      [spot.x, spot.y, spot.skin, spot.lean] = [g.x.ahead(this.handsLate), g.y.ahead(this.handsLate), 1, g.lean];
      return;
    }
    if (!h.up || width < 2) return void (spot.skin = 0);
    let [x, y, skin] = [h.x, h.y, 0];
    for (const reach of [p.head.r * 1.1, p.head.r * 0.6]) {
      const n = Math.max(2, Math.round((reach * width) / 2));
      const step = Math.max(1, Math.floor(n / 9));
      const [cx, cy] = [(0.5 - x * 0.5) * width, (0.5 - y * 0.5) * width];
      let [sum, all, sx, sy] = [0, 0, 0, 0];
      for (let j = -n; j <= n; j += step)
        for (let i = -n; i <= n; i += step) {
          const d = (i * i + j * j) / (n * n);
          if (d > 1) continue;
          const [u, v] = [Math.round(cx + i), Math.round(cy + j)];
          const w = 1 - d;
          all += w;
          if (u < 0 || v < 0 || u >= width || v >= width) continue;
          const [px, py] = [1 - (2 * u) / width, 1 - (2 * v) / width];
          if (this.people.list.some(({ head: f }) => Math.hypot(px - f.x, py - f.y) < f.r * 1.05 || (Math.abs(px - f.x) < f.r * 0.75 && py < f.y && py > f.y - f.r * 1.9))) continue;
          const g = (w * data[(v * width + u) * 4 + 1]) / 255;
          sum += g;
          sx += g * px;
          sy += g * py;
        }
      skin = sum / all;
      if (skin < 0.08) break;
      [x, y] = [sx / sum, sy / sum];
    }
    const jump = spot.skin === 0 || Math.hypot(x - spot.x, y - spot.y) > p.head.r * 0.5 ? 1 : 0.55;
    spot.x += (x - spot.x) * jump;
    spot.y += (y - spot.y) * jump;
    spot.skin = skin;
  }

  /** The hand where its skin is in this picture; not up when there is none. */
  private handOf(p: Person, side: number): Person['hands'][number] {
    const palm = this.palms.get(`${p.slot}${side}`);
    const h = p.hands[side];
    return palm?.skin ? { ...h, x: palm.x, y: palm.y, up: h.up && palm.skin > 0.2 } : { ...h, up: false };
  }

  update(dt: number, t: number, eye: Eye): void {
    this.cam.tick();
    if (this.keepOld === 'ask') {
      // One more drawing of the last look, for the picture that the new one will cover.
      this.keepOld = 'now';
      return;
    }
    this.t = t;
    this.eye.x = eye.x;
    this.eye.y = eye.y;
    const live = this.live;
    const c = (this.shown = this.campaign);
    this.sinceDrawn += dt;
    const u = this.wall.material.uniforms;
    if (!live) {
      this.scan = this.hold0 = u.hasOld.value = 0;
    } else if (u.hasOld.value || (this.hold0 += dt) > FIRST_LOOK_S) this.scan = Math.min(1, this.scan + dt / (u.hasOld.value ? SWITCH_S : SCAN_S));
    const eased = this.scan * 0.45 + this.scan * this.scan * (3 - 2 * this.scan) * 0.55;
    const line = 1.1 - eased * 2.5;
    // The cut goes through the viewer's eye and the line, so it lies on the line at any depth.
    this.cut.normal.set(0, 1, line / DISTANCE);
    this.cut.constant = this.scan >= 1 ? 9 : -line;
    const sheet = shirtSheet(c);
    u.shirts.value = sheet;
    u.hasShirts.value = sheet ? 1 : 0;
    u.hasFrame.value = live ? 1 : 0;
    u.hasMask.value = this.mask.image.width > 1 ? 1 : 0;
    u.silk.value = c.cloth;
    u.backOn.value = this.backs[c.back] ? 1 : 0;
    u.dim.value = c.back === 'dim' ? 1 : 0;
    u.inside.value = c.heads === 'helmet' ? 1 : 0;
    u.spots.value = c.heads === 'disco' ? 1 : 0;
    u.scan.value = this.scan;
    u.line.value = line;
    u.now.value = t % 1000;
    this.half.visible = this.split !== null;
    this.half.material.uniforms.split.value = this.split ?? -2;
    const accent = (u.accent.value as Color).set(c.accent);
    this.glow = [0.12 + accent.r * 0.3, 0.12 + accent.g * 0.3, 0.12 + accent.b * 0.3];
    if (c.lookbook && this.scan >= 1) {
      // Each shirt stays a while, then the next one is drawn down over it.
      this.look += dt / LOOKBOOK_S;
      const whole = Math.floor(this.look);
      u.look.value = 1 + whole + Math.min(0.999, (this.look - whole) * (LOOKBOOK_S / 0.9));
    } else u.look.value = 0;
    this.relight(c.back, dt);

    const bodyA = u.bodyA.value as Vector4[];
    const bodyB = u.bodyB.value as Vector4[];
    const heads = u.heads.value as Vector4[];
    const grips = u.grips.value as Vector4[];
    for (const list of [bodyB, heads, grips]) for (const v of list) v.w = 0;
    const used = new Set<object>();
    // Whoever looks larger stands nearer, so two heads side by side never grow into each other.
    let z = 0;
    let front = 0;
    for (const p of live ? [...this.people.list].sort((a, b) => a.head.r - b.head.r) : []) {
      const here = Math.max(0, 1 - p.missing / 0.45);
      bodyA[p.slot].set(...p.top, ...p.side);
      bodyB[p.slot].set(...p.down, p.light, Math.max(0.001, Math.min(1, p.age * 1.5) * Math.min(1, here * 3)));
      const head = this.headFor(c.heads, p.slot);
      if (head) {
        used.add(head.root);
        const pop = Math.min(1, p.age * 3) * Math.min(1, here * 2.5);
        const size = Math.max(0.001, p.head.r * head.scale * pop * (1 + Math.sin(pop * Math.PI) * 0.18));
        z = Math.min(3.4, z + size * 1.2);
        // Moved towards the eye and shrunk as much: it looks the same, only in front.
        const k = 1 - z / DISTANCE;
        head.root.position.set(p.head.x * k, p.head.y * k, z);
        z = Math.min(3.4, z + size * 1.2);
        head.root.rotation.set(p.head.pitch * 0.8, p.head.yaw, p.head.roll, 'YXZ');
        head.root.scale.setScalar(size * k);
        head.act(p.head, t);
        heads[p.slot].set(p.head.x, p.head.y, size, pop);
      }
      if (c.wear && p.head.eyes > 0) {
        const shades = c.wear === 'shades' ? this.shadesFor(p.slot) : null;
        const worn = c.wear === 'shades' ? null : this.wornFor(c.wear, p.slot);
        const root = (shades ?? worn)!.root;
        used.add(root);
        // In front of everything the person behind wears, invisible head included.
        const at = front ? Math.min(3.4, front + p.head.eyeR * 3.7) : 1;
        front = at + p.head.eyeR * 0.4;
        const k = 1 - at / DISTANCE;
        root.position.set(p.head.eyeX * k, p.head.eyeY * k, at);
        root.rotation.set(p.head.pitch, p.head.yaw, p.head.roll, 'YXZ');
        root.scale.setScalar(p.head.eyeR * k);
        shades?.act(Math.floor(this.look) + p.slot);
        worn?.act({ ...p, hands: [this.handOf(p, 0), this.handOf(p, 1)] }, t, dt);
      }
      if (c.item !== 'none' && this.scan >= 1) for (const i of [0, 1]) this.hold(p, i, c, dt, used);
    }
    for (const h of [...this.heads.values(), ...this.shades.values(), ...this.worn.values()]) h.root.visible = used.has(h.root);
    for (const [key, item] of this.items) {
      item.visible = used.has(item);
      if (!item.visible) this.held.delete(key);
    }
    this.dust.update(dt);
    if (dt === 0) this.rehearse();
  }

  /** The stage draws every world once before the show: let it meet all the materials then, not in front of people. */
  private rehearse(): void {
    const all = [...(['planet', 'disco', 'helmet', 'tv'] as const).flatMap((k) => [0, 1].map((s) => this.headFor(k, s)!.root)), ...(['can', 'perfume'] as const).map((k) => this.itemFor(k, `${k}00`)), this.shadesFor(0).root, ...(['flori', 'casti', 'fluturi', 'coroana'] as const).map((k) => this.wornFor(k, 0).root), ...[1, 2, 3].map((s) => this.wornFor('casti', s).root)];
    for (const root of all) {
      root.visible = true;
      root.position.set(0, 0, 0.3);
      root.scale.setScalar(0.02);
    }
    this.half.visible = true;
  }

  /** Props and prints take on the light of the room, or of the place people are sent to. */
  private relight(back: BackKind, dt: number): void {
    const { room, seenRoom: s } = this;
    const k = 1 - Math.exp(-dt * 1.5);
    room.level += (s.level - room.level) * k;
    room.x += (s.x - room.x) * k;
    room.y += (s.y - room.y) * k;
    room.tint.lerp(s.tint, k);
    const u = this.wall.material.uniforms;
    const key = u.key.value as Color;
    const place = PLACES[back];
    const bright = Math.min(1.15, 0.5 + room.level * 1.05);
    (u.roomLight.value as Color).setRGB(1, 1, 1).lerp(room.tint, 0.3).multiplyScalar(bright);
    if (place) {
      key.set(place.person).multiplyScalar(Math.max(0.62, Math.min(1.35, place.level / Math.max(0.15, room.level))));
      this.sun.color.set(place.sun);
      this.sun.intensity = place.power;
      this.sun.position.set(...place.from);
      this.sky.color.set(place.sky);
      this.sky.groundColor.set(place.ground);
      this.sky.intensity = 0.8;
      this.inner.environmentIntensity = 0.7;
    } else {
      key.setRGB(1, 1, 1);
      this.sun.color.set('#fff4e8').lerp(room.tint, 0.5);
      this.sun.intensity = 0.9 + room.level * 2.2;
      this.sun.position.set(room.x * 4, 1.6 + room.y * 2, 3);
      this.sky.color.set('#ffffff').lerp(room.tint, 0.6);
      this.sky.groundColor.set('#6a4a50').lerp(room.tint, 0.2);
      this.sky.intensity = 0.4 + room.level * 0.9;
      this.inner.environmentIntensity = 0.35 + room.level * 0.5;
    }
    sunlight.copy(this.sun.position).normalize();
  }

  /** Gives mirror balls their own lamps to reflect. A glow is light, not a thing: it leaves no mark in the alpha, or its whole square would get grain. */
  private dress(root: Group): void {
    root.traverse((o) => {
      const m = (o as Mesh<PlaneGeometry, MeshStandardMaterial>).material as MeshStandardMaterial | undefined;
      if (m?.blending === AdditiveBlending) {
        m.blending = CustomBlending;
        m.blendSrc = SrcAlphaFactor;
        m.blendDst = OneFactor;
        m.blendSrcAlpha = ZeroFactor;
        m.blendDstAlpha = OneFactor;
      }
      if (o.userData.party) (o as Mesh<PlaneGeometry, MeshStandardMaterial>).material.envMap = this.party;
    });
  }

  private headFor(kind: HeadKind, slot: number): HeadProp | null {
    if (kind === 'none') return null;
    const key = `${kind}${slot}`;
    let head = this.heads.get(key);
    if (!head) {
      head = makeHead(kind, slot, this.frame)!;
      this.dress(head.root);
      this.heads.set(key, head);
      this.inner.add(head.root);
    }
    return head;
  }

  private shadesFor(slot: number): Eyewear {
    let pair = this.shades.get(slot);
    if (!pair) {
      pair = makeEyewear(this.frame);
      this.shades.set(slot, pair);
      this.inner.add(pair.root);
    }
    return pair;
  }

  private wornFor(kind: WornKind, slot: number): Worn {
    const key = `${kind}${slot}`;
    let worn = this.worn.get(key);
    if (!worn) {
      worn = makeWorn(kind, slot);
      this.worn.set(key, worn);
      this.inner.add(worn.root);
    }
    return worn;
  }

  private itemFor(kind: ItemKind, key: string): Group {
    let item = this.items.get(key);
    if (!item) {
      item = makeItem(kind)!;
      this.dress(item);
      this.items.set(key, item);
      this.inner.add(item);
    }
    return item;
  }

  /** Raise a hand and the product is in it. */
  private hold(p: Person, side: number, c: Campaign, dt: number, used: Set<object>): void {
    const palm = this.palms.get(`${p.slot}${side}`);
    const h = { ...p.hands[side], ...(palm?.skin ? { x: palm.x, y: palm.y } : {}), ...(palm?.lean !== undefined ? { lean: palm.lean } : {}) };
    const key = `${c.item}${p.slot}${side}`;
    let held = this.held.get(key);
    // As tall as it is in life next to this person: a can is 17 cm, a head 24, and a raised hand is nearer.
    const body = (p.head.r * 1.6 + Math.hypot(...p.side) * 1.05) / 2;
    const size0 = Math.max(0.2, Math.min(0.7, body * (c.item === 'perfume' ? 0.85 : 1)));
    // Two hands together hold one product, not two grown into each other. The hand that had it first keeps it,
    // also when the other hand is counted to somebody else: the body model sometimes takes an arm for a person.
    // Side 0 is already dt older this frame when side 1 asks.
    const mine = `${c.item}${p.slot}`;
    const crowded = [...this.held].some(([k, o]) => {
      if (k === key || !k.startsWith(c.item)) return false;
      const own = k.startsWith(mine);
      const older = !held || (k < key ? o.since - dt >= held.since : o.since > held.since);
      // Two people's hands may come close; only products standing in each other are one too many.
      return older && Math.hypot(h.x - o.x, h.y - o.y) < size0 * (own ? (held ? 0.8 : 1) : 0.45);
    });
    const up = h.up && !!palm && palm.skin > (held ? 0.16 : 0.26) && !crowded;
    // It comes into a hand that has come to rest, not one that flies by.
    const last = this.moves.get(key) ?? { x: h.x, y: h.y, speed: 9 };
    if (dt > 0) last.speed += (Math.hypot(h.x - last.x, h.y - last.y) / dt - last.speed) * (1 - Math.exp(-dt / 0.09));
    last.x = h.x;
    last.y = h.y;
    this.moves.set(key, last);
    if (!held && (!up || last.speed > size0 * 2)) return;
    const item = this.itemFor(c.item, key);
    const r = (): number => Math.random() - 0.5;
    const away = h.x > p.head.x ? 1 : -1;
    if (!held) {
      held = { up: 0, since: 0, spray: 0.35, lean: 0, x: h.x, y: h.y };
      this.held.set(key, held);
      this.tally.raised++;
      (item.userData.paint as (own: boolean) => void)(c.id === 'brand');
    }
    held.since += dt;
    [held.x, held.y] = [h.x, h.y];
    // Upright with the arm, but slowly: a wrist that turns must not tip the product over. A lean that is no number would stay.
    const leanTo = Math.max(-0.35, Math.min(0.35, h.lean * 0.5));
    if (Number.isFinite(leanTo)) held.lean += (leanTo - held.lean) * (1 - Math.exp(-dt / 0.2));
    const lean = held.lean;
    // Shown to the camera: it stands in front of the hand, nothing over it. The guessed hand is the fist, so the
    // product's foot goes a little under it; the hand model's palm is where the fingers close round its middle.
    const above = palm?.lean !== undefined ? (c.item === 'perfume' ? 0.3 : 0.1) : c.item === 'perfume' ? 0.5 : 0.32;
    const x = h.x + Math.sin(lean) * size0 * above;
    const y = h.y + Math.cos(lean) * size0 * above;
    held.up = up ? Math.min(1, held.up + dt * 2.2) : held.up - dt * 5;
    if (held.up <= 0) {
      this.held.delete(key);
      return;
    }
    used.add(item);
    // Grows with a little overshoot.
    const grown = Math.max(0.001, 1 + 3 * (held.up - 1) ** 3 + 2 * (held.up - 1) ** 2);
    const size = size0 * grown;
    // Each at its own depth, so products of neighbours pass in front of each other.
    const z = 4 - (p.slot * 2 + side) * 0.1;
    const k = 1 - z / DISTANCE;
    item.position.set(x * k, y * k, z);
    item.rotation.set(0.1, p.head.yaw * 0.4 + Math.sin(this.t * 0.7 + side) * 0.05 + (1 - held.up) ** 2 * 1.6, -lean);
    item.scale.setScalar(size * k);
    const u = this.wall.material.uniforms;
    const slot = p.slot * 2 + side;
    // Its shadow on the person falls under the product, not under the hand.
    (u.grips.value as Vector4[])[slot].set(x, y, size0, Math.min(1, held.up * 1.5));
    if (!up || held.up < 1 || dt === 0) return;
    const mouth = (item.userData.mouth as number) * size;
    const mx = x + Math.sin(lean) * mouth;
    const my = y + Math.cos(lean) * mouth;
    if (c.item === 'perfume') {
      // A puff now and then, as from a real atomiser: fine drops first, then a cloud that hangs.
      held.spray -= dt;
      if (held.spray < -0.34) held.spray = 1.7;
      if (held.spray > 0) return;
      const way = -away;
      const fan = (): [number, number] => {
        const a = r() * 0.75 + 0.22;
        const v = 1.1 + Math.random() * 1.3;
        return [way * Math.cos(a) * v * size0 * 1.6, Math.sin(a) * v * size0 * 1.6];
      };
      for (let n = 0; n < 2; n++) this.dust.add('mist', mx, my, ...fan(), size0 * (0.28 + Math.random() * 0.34), MIST, 1.1 + Math.random() * 0.9);
      for (let n = 0; n < 3; n++) this.dust.add('spark', mx, my, ...fan(), 0.007 + Math.random() * 0.009, WARM, 0.5 + Math.random() * 0.7);
    }
  }

  /** Asks the graphics card how bright the room is, without waiting for the answer. */
  private async measure(renderer: WebGLRenderer): Promise<void> {
    this.metering = true;
    const px = new Uint8Array(64);
    try {
      this.meter.run(renderer);
      renderer.setRenderTarget(null);
      await renderer.readRenderTargetPixelsAsync(this.meter.out, 0, 0, 4, 4, px);
      const mean = [0, 0, 0];
      let x = 0;
      let y = 0;
      let sum = 1e-3;
      for (let i = 0; i < 16; i++) {
        const c = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]].map((v) => v / 255);
        const l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) ** 2;
        c.forEach((v, n) => (mean[n] += v / 16));
        sum += l;
        x += l * (1 - ((i % 4) / 3) * 2);
        y += l * (1 - (Math.floor(i / 4) / 3) * 2);
      }
      const level = mean[0] * 0.3 + mean[1] * 0.59 + mean[2] * 0.11;
      const s = this.seenRoom;
      s.level = level;
      s.tint.setRGB(...(mean.map((v) => Math.min(1.5, (v / Math.max(0.05, level)) ** 2)) as [number, number, number]));
      s.x = Math.max(-1, Math.min(1, (x / sum) * 2.5 - 0.12));
      s.y = Math.max(-0.2, Math.min(1, 0.4 + (y / sum) * 1.5));
    } catch (err) {
      console.warn('[mirror] light meter', err);
      this.meterAt = Infinity;
    } finally {
      this.metering = false;
    }
  }

  /** Shiny things reflect this very room and a few lamps. Done anew for every look, the light may have changed. */
  private reflect(renderer: WebGLRenderer): void {
    this.reflected = this.index;
    this.reflectedRoom = this.lastSeen > 0;
    const scene = studio(false);
    if (this.reflectedRoom) {
      scene.add(
        new Mesh(
          new SphereGeometry(9.5, 32, 24),
          new ShaderMaterial({ side: BackSide, uniforms: { frame: this.frame }, vertexShader: `varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: around }),
        ),
      );
    }
    const maker = new PMREMGenerator(renderer);
    const made = maker.fromScene(scene, 0.02);
    maker.dispose();
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      (o.geometry as PlaneGeometry).dispose();
      (o.material as Partial<MeshStandardMaterial>).map?.dispose();
      (o.material as ShaderMaterial).dispose();
    });
    this.reflection?.dispose();
    this.reflection = made;
    this.inner.environment = made.texture;
  }

  private affect(renderer: WebGLRenderer, out: WebGLRenderTarget, split: number): void {
    const c = this.shown;
    const line = this.wall.material.uniforms.line.value as number;
    this.effects.run(renderer, c.effect!, { lens: this.lens!.texture, size: this.size, t: this.t, dt: this.sinceDrawn, people: this.people.list.map((p) => ({ ...p, hands: [this.handOf(p, 0), this.handOf(p, 1)] as Person['hands'] })), line, split, accent: c.accent }, out);
    this.sinceDrawn = 0;
  }

  prepare(renderer: WebGLRenderer): void {
    if (!this.party) {
      const maker = new PMREMGenerator(renderer);
      this.party = maker.fromScene(studio(true), 0.005).texture;
      maker.dispose();
      for (const h of this.heads.values()) this.dress(h.root);
      this.effects.warm(renderer);
    }
    if (this.reflected !== this.index || (this.lastSeen > 0 && !this.reflectedRoom)) this.reflect(renderer);
    const u = this.wall.material.uniforms;
    if (this.keepOld === 'now') {
      this.keepOld = 'no';
      this.old ??= target(1024, 4);
      const split = this.half.visible;
      this.half.visible = false;
      if (this.shown.effect && this.lens) {
        renderer.setRenderTarget(this.lens);
        renderer.render(this.inner, this.camera);
        this.affect(renderer, this.old, -2);
      } else {
        renderer.setRenderTarget(this.old);
        renderer.render(this.inner, this.camera);
      }
      renderer.setRenderTarget(null);
      this.half.visible = split;
      // The shader reads it from the next drawing on, when the new look begins at the top.
      u.old.value = this.old.texture;
      u.hasOld.value = this.scan > 0 ? 1 : 0;
      this.scan = this.look = 0;
      return;
    }
    if (this.fresh) {
      this.fresh = false;
      for (const s of this.steps) s.run(renderer);
      if (!this.metering && this.t > this.meterAt) {
        this.meterAt = this.t + 0.7;
        void this.measure(renderer);
      }
    } else if (this.lettersReady && this.sheetsToDraw.length) {
      // One sheet of shirts per drawing, while the camera wakes up.
      const sheet = shirtSheet(this.sheetsToDraw.pop()!);
      if (sheet) renderer.initTexture(sheet);
    }
    const back = this.backs[this.campaign.back];
    if (back) {
      if (!this.backTarget) {
        this.backTarget = target(1024, 4);
        this.backTarget.texture.generateMipmaps = true;
        this.backTarget.texture.minFilter = LinearMipmapLinearFilter;
      }
      back.update(0.016, this.t, this.eye);
      back.prepare?.(renderer);
      renderer.setRenderTarget(this.backTarget);
      renderer.render(back.scene, back.camera);
      u.back.value = this.backTarget.texture;
    }
    this.lens ??= target(this.size, 4);
    if (this.lens.width !== this.size) this.lens.setSize(this.size, this.size);
    renderer.setRenderTarget(this.lens);
    renderer.render(this.inner, this.camera);
    const affected = this.shown.effect && this.live;
    if (!affected) this.effects.use(null);
    if (affected) {
      this.effected ??= target(this.size, 0);
      if (this.effected.width !== this.size) this.effected.setSize(this.size, this.size);
      this.affect(renderer, this.effected, this.split ?? -2);
    }
    const f = this.finish.material.uniforms;
    f.lens.value = affected ? this.effected!.texture : this.lens.texture;
    f.size.value = this.size;
    f.now.value = this.t % 100;
    f.split.value = this.split ?? -2;
    (f.veil.value as Color).copy(this.room.tint).multiplyScalar(0.3 + this.room.level);
    renderer.setRenderTarget(null);
  }
}
