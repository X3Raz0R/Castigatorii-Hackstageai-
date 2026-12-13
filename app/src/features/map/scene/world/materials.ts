/**
 * The few materials of the scene. Everything is shaded directly in display
 * colour: a dim warm sky, one soft key light, plus the baked lamp light read at
 * the foot of each vertex. No three.js lights, shadows or tone mapping.
 */
import * as THREE from 'three';
import { PORTAL_CELLS } from './portalArt';
import { BAKE_HALF, BAKE_X, BAKE_Y } from './light';
import { SHORE_GLSL } from '../layout';
import { SIGN_ROWS } from './landmarks';
import { PEOPLE_KINDS, TREE_KINDS } from './sprites';

export const BG = new THREE.Color(0x0e / 255, 0x0b / 255, 0x0c / 255);

export interface SceneUniforms {
  uTime: { value: number };
  uLight: { value: THREE.Texture | null };
  /** Camera position in scene units. */
  uEye: { value: THREE.Vector3 };
  /** The screen's right, up and towards-the-eye directions in the scene. */
  uRight: { value: THREE.Vector3 };
  uUp: { value: THREE.Vector3 };
  uBack: { value: THREE.Vector3 };
  /** Pixels covered by one metre at distance 1 (points are sized in metres). */
  uPx: { value: number };
}

export function sceneUniforms(light: THREE.Texture): SceneUniforms {
  return { uTime: { value: 0 }, uLight: { value: light }, uEye: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 0, 1) }, uBack: { value: new THREE.Vector3(0, -1, 0) }, uPx: { value: 1 } };
}

/** Middle and reach of the part of the world that is lit at all. */
export const FADE_AT = { x: 12, y: -52, r: 262 } as const;

/** 0 in the festival, 1 where everything has sunk into the background. */
export const FADE = /* glsl */ `
float festFade(vec2 p) {
  vec2 q = (p - vec2(${FADE_AT.x.toFixed(1)}, ${FADE_AT.y.toFixed(1)})) / ${FADE_AT.r.toFixed(1)};
  return smoothstep(0.60, 1.0, length(q));
}
const vec3 BG = vec3(${BG.r.toFixed(4)}, ${BG.g.toFixed(4)}, ${BG.b.toFixed(4)});
// Night air: what is far from the eye (in eye heights, so every zoom looks alike) loses
// contrast into a cool haze. A depth cue, not a fade: it never reaches full strength.
const vec3 HAZE = vec3(0.085, 0.095, 0.135);
float hazeK(vec3 p, vec3 eye) { return smoothstep(1.2, 2.4, length(p - eye) / max(eye.z, 1.0)) * 0.32; }
`;

const BAKE = /* glsl */ `
vec2 bakeUv(vec2 p) { return vec2(p.x - ${BAKE_X.toFixed(1)}, ${BAKE_Y.toFixed(1)} - p.y) / ${(BAKE_HALF * 2).toFixed(1)} + 0.5; }
`;

const base = (u: SceneUniforms, params: THREE.ShaderMaterialParameters & { uniforms?: Record<string, THREE.IUniform> }): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ ...params, uniforms: { ...u, ...params.uniforms } });

// ────────────────────────── solid things ─────────────────────────────

const SOLID_V = /* glsl */ `
attribute vec4 tint;
uniform sampler2D uLight;
varying vec4 vTint;
varying vec3 vN;
varying vec3 vP;
varying vec3 vPool;
${BAKE}
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  vTint = tint;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vTint.rgb *= instanceColor;
  #endif
  vec4 w = modelMatrix * p;
  vP = w.xyz;
  vN = mat3(modelMatrix) * n;
  vPool = texture2D(uLight, bakeUv(w.xy + vN.xy * 2.0)).rgb * exp(-w.z / 7.0);
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

const SOLID_F = /* glsl */ `
varying vec4 vTint;
varying vec3 vN;
varying vec3 vP;
varying vec3 vPool;
uniform vec3 uEye;
${FADE}
void main() {
  vec3 n = normalize(vN);
  // Cool moonlight from above and the north-west, warm lamps from below: the contrast reads as night.
  vec3 sky = mix(vec3(0.12, 0.12, 0.15), vec3(0.31, 0.33, 0.40), n.z * 0.5 + 0.5);
  float key = max(dot(n, normalize(vec3(-0.62, 0.30, 0.6))), 0.0);
  vec3 lamp = vPool * (0.95 + 0.35 * n.z);
  float foot = mix(0.55, 1.0, smoothstep(0.0, 2.6, vP.z));
  vec3 lit = vTint.rgb * (sky + key * vec3(0.27, 0.29, 0.36) + lamp * 1.35) * foot;
  vec3 col = mix(lit, vTint.rgb, vTint.a);
  col = mix(col, HAZE, hazeK(vP, uEye));
  gl_FragColor = vec4(mix(col, BG, festFade(vP.xy)), 1.0);
}
`;

export const solid = (u: SceneUniforms): THREE.ShaderMaterial => base(u, { vertexShader: SOLID_V, fragmentShader: SOLID_F });

// ───────────────────────── trees and people ──────────────────────────

/** Soft edges without sorting: coverage comes from the picture's alpha, the canvas stays opaque. */
const CUTOUT = {
  alphaToCoverage: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.ZeroFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;

const SPRITE_HEAD = /* glsl */ `
attribute vec4 foot;
attribute vec4 tint;
uniform sampler2D uLight;
uniform float uTime;
uniform vec3 uRight; uniform vec3 uUp;
varying vec2 vUv; varying vec4 vTint; varying vec3 vPool; varying vec2 vFoot; varying float vRise;
${BAKE}
`;

export const trees = (u: SceneUniforms, atlas: THREE.Texture): THREE.ShaderMaterial =>
  base(u, {
    ...CUTOUT,
    uniforms: { uAtlas: { value: atlas } },
    vertexShader: /* glsl */ `
${SPRITE_HEAD}
varying vec3 vFrom;
void main() {
  float mirror = tint.a > 0.5 ? -1.0 : 1.0;
  float sway = sin(uTime * 0.8 + foot.x * 0.7 + foot.y * 0.4) * 0.012 * position.y;
  vec3 p = vec3(foot.xy, 0.0) + uRight * (position.x + sway) * foot.z * mirror + uUp * position.y * foot.z;
  vUv = vec2((foot.w + position.x + 0.5) / ${TREE_KINDS.toFixed(1)}, position.y);
  vTint = vec4(tint.rgb, mirror);
  vFoot = foot.xy; vRise = position.y;
  vec2 uv = bakeUv(foot.xy);
  vPool = texture2D(uLight, uv).rgb;
  // The light comes from where the ground around is brighter.
  float e = 4.5;
  float gx = texture2D(uLight, bakeUv(foot.xy + vec2(e, 0.0))).r - texture2D(uLight, bakeUv(foot.xy - vec2(e, 0.0))).r;
  float gy = texture2D(uLight, bakeUv(foot.xy + vec2(0.0, e))).r - texture2D(uLight, bakeUv(foot.xy - vec2(0.0, e))).r;
  vFrom = vec3(gx, gy, 0.16);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uRight; uniform vec3 uUp; uniform vec3 uBack;
varying vec2 vUv; varying vec4 vTint; varying vec3 vPool; varying vec2 vFoot; varying float vRise; varying vec3 vFrom;
uniform vec3 uEye;
${FADE}
void main() {
  vec4 t = texture2D(uAtlas, vUv);
  float a = clamp((t.a - 0.45) / max(fwidth(t.a), 0.0001) + 0.5, 0.0, 1.0);
  if (a < 0.05) discard;
  vec2 m = (t.rg * 2.0 - 1.0) * vec2(vTint.a, 1.0);
  vec3 n = normalize(uRight * m.x + uUp * m.y + uBack * sqrt(max(0.05, 1.0 - dot(m, m))));
  float leaf = smoothstep(0.12, 0.85, t.b);
  vec3 sky = vec3(0.30, 0.34, 0.36) * (0.22 + 0.78 * max(n.z, 0.0));
  float facing = max(dot(n, normalize(vFrom)), 0.0);
  vec3 lamp = vPool / (1.0 + 0.55 * vPool.r) * (0.7 + 2.0 * facing) * mix(1.1, 0.9, vRise);
  vec3 col = vTint.rgb * (0.16 + 1.35 * leaf) * (sky + lamp * vec3(1.25, 1.0, 0.72));
  col = mix(col, HAZE, hazeK(vec3(vFoot, 0.0), uEye));
  gl_FragColor = vec4(mix(col, BG, festFade(vFoot)), a);
}`,
  });

export const people = (u: SceneUniforms, atlas: THREE.Texture): THREE.ShaderMaterial =>
  base(u, {
    ...CUTOUT,
    uniforms: { uAtlas: { value: atlas } },
    vertexShader: /* glsl */ `
${SPRITE_HEAD}
void main() {
  float seed = fract(foot.x * 0.731 + foot.y * 0.417);
  float jump = abs(sin(uTime * (3.2 + seed * 1.4) + seed * 40.0)) * 0.42 * tint.a;
  vec3 p = vec3(foot.xy, jump + 0.05 + fract(foot.w) * 10.0) + uRight * position.x * foot.z * 0.5 + uUp * position.y * foot.z;
  vUv = vec2((floor(foot.w) + position.x + 0.5) / ${PEOPLE_KINDS.toFixed(1)}, position.y);
  vTint = tint; vFoot = foot.xy; vRise = position.y;
  vPool = texture2D(uLight, bakeUv(foot.xy)).rgb;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv; varying vec4 vTint; varying vec3 vPool; varying vec2 vFoot; varying float vRise;
uniform vec3 uEye;
${FADE}
void main() {
  vec4 t = texture2D(uAtlas, vUv);
  float a = clamp((t.a - 0.45) / max(fwidth(t.a), 0.0001) + 0.5, 0.0, 1.0);
  if (a < 0.05) discard;
  vec3 cloth = vTint.rgb * t.r * mix(1.0, 0.72, vTint.a) + vec3(0.86, 0.62, 0.47) * t.g + vec3(0.15, 0.14, 0.17) * t.b;
  vec3 col = cloth * (vec3(0.30, 0.27, 0.26) + vPool * vec3(1.15, 0.98, 0.8)) * mix(0.55, 1.2, vRise);
  col = mix(col, HAZE, hazeK(vec3(vFoot, 0.0), uEye));
  gl_FragColor = vec4(mix(col, BG, festFade(vFoot)), a);
}`,
  });

// ───────────────────────────── planets ───────────────────────────────

/** Five painted globes, washed from below by the lamps at their feet. `globe` = centre, `kind` picks the picture. */
export const planets = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
attribute float kind;
varying vec3 vN; varying vec3 vP; varying float vKind;
void main() { vN = normal; vP = position; vKind = kind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
varying vec3 vN; varying vec3 vP; varying float vKind;
${FADE}
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return noise(p) * 0.5 + noise(p * 2.03) * 0.27 + noise(p * 4.1) * 0.15 + noise(p * 8.3) * 0.08; }
/** Rings of light and dark, like old impacts. */
float craters(vec3 p) {
  vec3 i = floor(p), f = fract(p) - 0.5;
  float r = length(f + (hash(i) - 0.5) * 0.4);
  float big = 0.16 + 0.22 * hash(i + 3.0);
  return (1.0 - smoothstep(big * 0.55, big, r)) * -0.7 + (1.0 - smoothstep(0.0, 0.07, abs(r - big))) * 0.5;
}
void main() {
  vec3 n = normalize(vN);
  vec3 col;
  if (vKind < 0.5) {
    float h = n.z * 0.92 + n.x * 0.32;
    float w = h * 5.2 + (fbm(vec3(n.x * 3.0, n.y * 3.0, h * 12.0)) - 0.5) * 0.9;
    float b = 0.5 + 0.5 * sin(w * 3.6);
    float thin = fbm(vec3(h * 26.0, n.x * 1.6, n.y * 1.6));
    col = mix(vec3(0.95, 0.85, 0.70), vec3(0.74, 0.43, 0.22), smoothstep(0.35, 0.85, b));
    col = mix(col, vec3(0.50, 0.24, 0.12), smoothstep(0.55, 0.75, thin) * 0.55);
    vec2 s = vec2(n.x - 0.36, h + 0.28) * vec2(1.0, 2.0);
    col = mix(col, vec3(0.79, 0.33, 0.14), (1.0 - smoothstep(0.12, 0.26, length(s))));
  } else if (vKind < 1.5) {
    float land = fbm(n * 2.3 + 4.2);
    col = mix(vec3(0.05, 0.17, 0.38), vec3(0.09, 0.33, 0.55), smoothstep(0.35, 0.5, land));
    col = mix(col, mix(vec3(0.22, 0.38, 0.16), vec3(0.58, 0.47, 0.27), fbm(n * 5.0)), smoothstep(0.50, 0.54, land));
    col = mix(col, vec3(0.92), smoothstep(0.53, 0.70, fbm(n * vec3(3.2, 3.2, 5.6) + 11.0)) * 0.9);
  } else if (vKind < 2.5) {
    col = mix(vec3(0.52, 0.49, 0.45), vec3(0.88, 0.84, 0.77), smoothstep(0.35, 0.62, fbm(n * 2.2 + 1.0)));
    col += craters(n * 2.9) * 0.16 + craters(n * 6.1 + 2.0) * 0.09;
  } else if (vKind < 3.5) {
    col = mix(vec3(0.62, 0.25, 0.12), vec3(0.89, 0.49, 0.28), smoothstep(0.36, 0.62, fbm(n * 2.6 + 7.0)));
    col = mix(col, vec3(0.34, 0.13, 0.08), smoothstep(0.56, 0.70, fbm(n * 4.4 + 2.0)) * 0.7);
    col += craters(n * 3.6 + 5.0) * 0.08;
  } else if (vKind < 4.5) {
    col = mix(vec3(0.62, 0.70, 0.74), vec3(0.94, 0.95, 0.93), smoothstep(0.30, 0.66, fbm(n * 2.0 + 3.0)));
  } else if (vKind < 5.5) {
    // The sun: boiling, and bright on its own.
    float f = fbm(n * 5.0 + 2.0) * 0.7 + fbm(n * 11.0) * 0.4;
    col = mix(vec3(0.66, 0.16, 0.03), vec3(1.0, 0.56, 0.14), smoothstep(0.34, 0.66, f));
    col = mix(col, vec3(1.0, 0.86, 0.46), smoothstep(0.62, 0.82, f));
  } else {
    float swirl = fbm(n * 2.2 + fbm(n * 3.4) * 2.2);
    col = mix(vec3(0.86, 0.24, 0.56), vec3(1.0, 0.62, 0.82), smoothstep(0.34, 0.62, swirl));
    col = mix(col, vec3(1.0, 0.86, 0.92), smoothstep(0.62, 0.74, swirl) * 0.7);
  }
  float sky = 0.30 + 0.22 * n.z + 0.22 * max(dot(n, normalize(vec3(-0.5, 0.5, 0.5))), 0.0);
  float below = pow(max(0.0, dot(n, normalize(vec3(-0.38, 0.65, -0.62)))), 1.5);
  vec3 lit = col * (sky * vec3(1.0, 0.95, 0.92) + below * vec3(1.1, 0.72, 0.36)) + below * below * vec3(0.20, 0.11, 0.02);
  // The balloons of the sun and of the pink planet are lit from inside.
  if (vKind > 4.5) lit = max(lit, col * 0.82);
  gl_FragColor = vec4(mix(lit, BG, festFade(vP.xy)), 1.0);
}`,
  });

// ────────────────────────── brushed metal ────────────────────────────

/** The portal rings. `tint` = radius across the band, then the angle round the ring as a direction. */
export const metal = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
attribute vec4 tint;
uniform sampler2D uLight;
varying vec3 vN; varying vec3 vP; varying vec3 vPool; varying vec3 vAt;
${BAKE}
void main() {
  vP = position; vN = normal; vAt = vec3(tint.r, tint.gb * 2.0 - 1.0);
  vPool = texture2D(uLight, bakeUv(position.xy + vec2(-1.5, 2.6))).rgb * exp(-position.z / 12.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uEye;
varying vec3 vN; varying vec3 vP; varying vec3 vPool; varying vec3 vAt;
${FADE}
float h(float x) { return fract(sin(x * 91.7) * 4375.5); }
float smoothHash(float x) { return mix(h(floor(x)), h(floor(x) + 1.0), smoothstep(0.0, 1.0, fract(x))); }
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uEye - vP);
  // Brushed round the ring: light gathers in fans, as on the bottom of a steel pan, and slides with the eye.
  float a = atan(vAt.z, vAt.y) + dot(v, vec3(-0.8, -0.5, 0.0)) * 1.5;
  float fan = pow(max(0.0, 0.5 + 0.5 * cos(2.0 * (a - 2.1))), 3.0) * 0.75 + pow(max(0.0, 0.5 + 0.5 * cos(3.0 * a + 1.0)), 6.0) * 0.30;
  float brush = smoothHash(vAt.x * 90.0) * 0.6 + smoothHash(vAt.x * 37.0 + vAt.y * 2.0) * 0.4;
  float patina = smoothHash(vAt.y * 7.0 + vAt.z * 3.0 + 13.0) * 0.6 + smoothHash(vAt.z * 15.0 - vAt.y * 6.0 + 31.0) * 0.4;
  vec3 steel = mix(vec3(0.40, 0.335, 0.285), vec3(0.93, 0.86, 0.79), fan) * (0.84 + 0.22 * brush) * (0.86 + 0.22 * patina);
  steel *= 0.62 + 0.45 * max(dot(n, normalize(vec3(-0.4, 0.65, 0.65))), 0.0);
  // The foot picks up the lamps around it.
  vec3 col = steel + vec3(0.72, 0.50, 0.32) * vPool * 0.8;
  gl_FragColor = vec4(mix(col, BG, festFade(vP.xy)), 1.0);
}`,
  });

// ─────────────────────────────── ground ──────────────────────────────

/** Multiplies maplibre's flat ground by the baked light (0.5 = unchanged, 1 = twice as bright). */
export const groundLight = (u: SceneUniforms, baked: THREE.Texture): THREE.ShaderMaterial =>
  base(u, {
    uniforms: { uGround: { value: baked } },
    vertexShader: /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform sampler2D uGround;
varying vec2 vP;
${BAKE}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec3 g = texture2D(uGround, bakeUv(vP)).rgb;
  // A touch more contrast: the gaps between lamp pools fall darker, the pools keep their glow.
  g *= mix(0.78, 1.06, smoothstep(0.12, 0.45, dot(g, vec3(0.333))));
  vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * vP + 700.0;
  float grain = noise(q * 0.45) * 0.4 + noise(q.yx * 1.7 + 3.0) * 0.3 + noise(q.yx * 3.1 + 9.0) * 0.3;
  // Broad patches (trampled, damp, dry) so no open ground is one even colour; damp leans cool.
  float patchy = noise(q * 0.06) * 0.65 + noise(q.yx * 0.17 + 5.0) * 0.35;
  vec3 tone = mix(vec3(0.84, 0.88, 0.94), vec3(1.07, 1.03, 0.97), smoothstep(0.25, 0.75, patchy));
  gl_FragColor = vec4(g * tone * (0.80 + grain * 0.40), 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

/** Sinks the far ground into the background colour. */
export const groundFade = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
varying vec2 vP;
uniform vec3 uEye;
${FADE}
void main() {
  float f = festFade(vP), h = hazeK(vec3(vP, 0.0), uEye);
  float a = 1.0 - (1.0 - f) * (1.0 - h);
  gl_FragColor = vec4((BG * f + HAZE * h * (1.0 - f)) / max(a, 1e-4), a);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

// ─────────────────────────────── the sea ─────────────────────────────

export const sea = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec3 uEye;
uniform vec3 uBack;
uniform sampler2D uLight;
varying vec2 vP;
${FADE}
${BAKE}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
${SHORE_GLSL}
void main() {
  // c.x = out to sea, c.y = along the coast.
  vec2 c = vec2(dot(vP, OUT), dot(vP, ALONG));
  float swash = sin(uTime * 0.55 + c.y * 0.05) * 0.5 + noise(vec2(c.y * 0.16, uTime * 0.12)) * 2.0;
  float d = c.x - shore(c.y) - swash + 1.0;
  if (d < 0.0) discard;
  float depth = smoothstep(0.0, 22.0, d);
  vec3 col = mix(vec3(0.070, 0.300, 0.300), vec3(0.016, 0.135, 0.165), smoothstep(0.0, 0.45, depth));
  col = mix(col, vec3(0.010, 0.062, 0.088), smoothstep(0.35, 1.0, depth));

  // Small wind waves over long swells that run along the beach.
  float n = noise(vec2(c.y * 0.12, d * 0.35 - uTime * 0.16));
  float swell = sin(d * 0.95 - uTime * 0.8 + n * 3.4 + sin(c.y * 0.07) * 1.4);
  vec2 q = vec2(c.y * 0.55 + d * 0.22, d * 1.25 - uTime * 0.5);
  float chop = noise(q) * 0.6 + noise(q * 2.3 + 5.0) * 0.4;
  col *= 0.86 + 0.34 * chop + 0.13 * swell;
  col += smoothstep(0.64, 0.86, chop) * vec3(0.028, 0.085, 0.092);

  // The moon's path on the water: the moon sits low ahead of the viewer, so its broken
  // silver band runs straight away from the eye, widening with distance.
  vec2 ahead = normalize(-uBack.xy + vec2(0.01, 0.0)); // offset: never normalize zero, even in mediump
  vec2 fromEye = vP - uEye.xy;
  float far = max(dot(fromEye, ahead), 1.0);
  float side = dot(fromEye, vec2(-ahead.y, ahead.x)) / (3.0 + far * 0.008);
  float path = (exp(-side * side * 1.6) + 0.2 * exp(-side * side * 0.04)) * smoothstep(2.0, 30.0, d);
  col += path * (0.06 + 0.9 * smoothstep(0.5, 0.9, chop * 0.8 + swell * 0.2)) * vec3(0.55, 0.62, 0.72);

  // Glints of the lamps on the water near the sand.
  vec2 gp = vec2(c.y * 1.5, d * 3.4 - uTime * 1.3);
  float glint = step(0.95, hash(floor(gp))) * smoothstep(0.2, 0.9, sin(uTime * 1.7 + hash(floor(gp) + 7.0) * 40.0)) * (1.0 - smoothstep(0.0, 0.5, length(fract(gp) - 0.5)));
  col += glint * vec3(1.0, 0.76, 0.46) * exp(-d / 9.0) * 0.5;

  // Foam: the lace at the sand, then broken lines of surf rolling in.
  float lace = noise(c * vec2(1.5, 0.9) + vec2(0.0, uTime * 0.12)) * 0.62 + noise(c * vec2(3.1, 2.0) + 4.0) * 0.42;
  float foam = (1.0 - smoothstep(0.2, 3.4, d + (noise(vec2(c.y * 0.4, uTime * 0.1)) - 0.5) * 2.0)) * smoothstep(0.32, 0.70, lace + 0.42 * smoothstep(1.6, 0.0, d));
  for (int k = 0; k < 3; k++) {
    float at = mix(11.0, 0.8, fract(uTime * 0.045 + float(k) * 0.333));
    float wob = (noise(vec2(c.y * 0.16 + float(k) * 9.0, uTime * 0.08)) - 0.5) * 4.2;
    float along = smoothstep(0.30, 0.62, noise(vec2(c.y * 0.09 + float(k) * 17.0, uTime * 0.05)));
    float w = 0.6 + (11.0 - at) * 0.10;
    foam += (1.0 - smoothstep(0.0, w, abs(d - at - wob))) * smoothstep(0.40, 0.75, lace) * along * (1.0 - smoothstep(7.5, 11.0, at));
  }
  col = mix(col, vec3(0.86, 0.83, 0.77), clamp(foam, 0.0, 1.0) * 0.92);
  col = mix(col, HAZE, hazeK(vec3(vP, 0.0), uEye));
  gl_FragColor = vec4(mix(col, BG, festFade(vP)), 1.0);
}`,
  });

// ───────────────────────────── bulbs ─────────────────────────────────

/** Small lamps: a hot core in a tight halo, never smaller than a pixel and a half. */
export const bulbs = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
attribute vec4 tint;
uniform float uPx;
uniform float uTime;
varying vec4 vC;
varying float vCore;
${FADE}
void main() {
  vCore = tint.a > 0.36 ? 0.0 : 1.0; // the big ones are only a glow
  vec4 w = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  float size = tint.a * 12.75 * uPx / gl_Position.w;
  float twinkle = 0.86 + 0.14 * sin(uTime * 1.6 + position.x * 1.7 + position.y * 2.3);
  float small = clamp(size / 5.0, 0.0, 1.0);
  gl_PointSize = max(size, 5.0);
  vC = vec4(tint.rgb, twinkle * mix(0.6, 1.0, small) * (1.0 - festFade(w.xy)));
}`,
    fragmentShader: /* glsl */ `
varying vec4 vC;
varying float vCore;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = (1.0 - smoothstep(0.10, 0.46, d)) * vCore;
  float halo = (1.0 - d) * (1.0 - d) * 0.42;
  gl_FragColor = vec4((vC.rgb * halo + mix(vC.rgb, vec3(1.0, 0.95, 0.86), 0.6) * core) * vC.a, 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

// ───────────────────────────── stage ─────────────────────────────────

/** LED walls: one slow picture of liquid light across all screens of a stage, in gold, blue or pink. */
export const led = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
attribute float hue;
varying vec2 vUv;
varying vec2 vP;
varying float vHue;
void main() { vHue = hue; vUv = uv; vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec2 vP;
varying float vHue;
${FADE}
void main() {
  // vUv.x runs across the whole stage, -1..1; vUv.y 0..1. Liquid gold, flowing.
  vec2 p = vec2(vUv.x * 2.4, vUv.y * 1.1);
  float t = uTime * 0.22;
  vec2 q = p + 0.55 * vec2(sin(p.y * 2.6 + t * 1.7), cos(p.x * 2.1 - t * 1.3));
  q += 0.28 * vec2(sin(q.y * 4.1 - t * 2.0), cos(q.x * 3.7 + t));
  float f = 0.5 + 0.5 * sin(q.x * 2.4 + q.y * 3.8 + t);
  float vein = pow(max(0.0, 1.0 - abs(sin(q.x * 3.1 - q.y * 4.6 + t * 1.4))), 5.0);
  vec3 col = mix(vec3(0.34, 0.12, 0.02), vec3(0.96, 0.50, 0.10), smoothstep(0.05, 0.75, f));
  col = mix(col, vec3(1.0, 0.82, 0.42), smoothstep(0.62, 1.0, f) * 0.85);
  col += vein * vec3(1.0, 0.80, 0.46) * 0.8;
  if (vHue > 1.5) col = mix(vec3(0.42, 0.04, 0.16), vec3(1.0, 0.44, 0.50), f) + vein * vec3(1.0, 0.70, 0.62) * 0.7;
  else if (vHue > 0.5) col = mix(vec3(0.02, 0.07, 0.30), vec3(0.14, 0.42, 0.95), f) + vein * vec3(0.60, 0.80, 1.0) * 0.8;
  gl_FragColor = vec4(mix(col, BG, festFade(vP)), 1.0);
}`,
    side: THREE.DoubleSide,
  });

/** Lit writing. */
export const signs = (u: SceneUniforms, picture: THREE.Texture): THREE.ShaderMaterial =>
  base(u, {
    uniforms: { uPicture: { value: picture } },
    vertexShader: /* glsl */ `
varying vec2 vUv; varying vec2 vP;
void main() { vUv = vec2(uv.x, uv.y / ${SIGN_ROWS.toFixed(1)}); vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform sampler2D uPicture;
varying vec2 vUv; varying vec2 vP;
${FADE}
void main() { gl_FragColor = vec4(mix(texture2D(uPicture, vUv).rgb, BG, festFade(vP)), 1.0); }`,
  });

/** Light beams: additive cones that fade along their length (`uv.y`) and sway from the top. */
export const beams = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
attribute vec4 tint;
attribute vec4 pivot;
uniform float uTime;
varying vec3 vC;
varying vec2 vUv;
void main() {
  vec3 p = position - pivot.xyz;
  float a = sin(uTime * 0.5 + pivot.w) * 0.34;
  p.xy += vec2(cos(pivot.w * 2.0), sin(pivot.w * 2.0)) * a * length(p);
  vC = tint.rgb;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p + pivot.xyz, 1.0);
}`,
    fragmentShader: /* glsl */ `
varying vec3 vC;
varying vec2 vUv;
void main() {
  float edge = smoothstep(0.0, 0.5, vUv.x) * (1.0 - smoothstep(0.5, 1.0, vUv.x));
  float len = (1.0 - vUv.y) * (1.0 - vUv.y);
  gl_FragColor = vec4(vC * edge * len * 0.17, 1.0);
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

// ──────────────────────────── portals ────────────────────────────────


/** The far side inside a ring: a painted place with a little depth, darker at the rim. */
export const portalView = (u: SceneUniforms, atlas: THREE.Texture): THREE.ShaderMaterial =>
  base(u, {
    uniforms: { uAtlas: { value: atlas } },
    vertexShader: /* glsl */ `
attribute vec2 cell;
attribute vec3 side;
varying vec2 vUv; varying vec2 vCell; varying vec3 vP; varying vec3 vSide; varying vec3 vN;
void main() {
  vUv = uv; vCell = cell; vP = position; vSide = side; vN = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uEye;
uniform float uTime;
varying vec2 vUv; varying vec2 vCell; varying vec3 vP; varying vec3 vSide; varying vec3 vN;
${FADE}
void main() {
  vec3 v = normalize(uEye - vP);
  float facing = abs(dot(v, vN)) + 0.35;
  vec2 shift = vec2(dot(v, vSide), v.z - 0.5) / facing * 0.06;
  vec2 p = (vUv - 0.5) * 0.80 - shift + 0.5;
  p = clamp(p, 0.004, 0.996);
  vec3 col = texture2D(uAtlas, (vCell + vec2(p.x, 1.0 - p.y)) / ${PORTAL_CELLS.toFixed(1)}).rgb;
  float r = length(vUv - 0.5) * 2.0;
  col *= 1.0 - 0.35 * smoothstep(0.86, 1.0, r);
  col *= 0.98 + 0.04 * sin(uTime * 1.3 + vCell.x * 3.0 + vCell.y * 5.0);
  gl_FragColor = vec4(mix(col * 1.12, BG, festFade(vP.xy)), 1.0);
}`,
    side: THREE.DoubleSide,
  });

// ───────────────────────────── route ─────────────────────────────────

/** The walking route: rounded dashes flowing towards the target, always on top, constant width on screen. */
export const route = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    uniforms: { uWidth: { value: 1 }, uGrow: { value: 1 }, uLength: { value: 1 } },
    vertexShader: /* glsl */ `
attribute vec3 along;
attribute vec2 nrm;
uniform float uWidth;
varying vec2 vS;
void main() {
  vS = vec2(along.x, along.y);
  vec3 p = position + vec3(nrm * along.y * uWidth * 0.5, 0.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uWidth; uniform float uTime; uniform float uGrow; uniform float uLength;
varying vec2 vS;
void main() {
  if (vS.x > uGrow * uLength) discard;
  float w = uWidth;
  // The tube is drawn 1.0 wide, the casing fills the rest.
  float period = w * 2.1;
  float dash = w * 1.15;
  float x = mod(vS.x - uTime * w * 0.9, period) - period * 0.5;
  float y = vS.y * w * 0.5;
  float half_ = dash * 0.5 - w * 0.29;
  float d = length(vec2(max(abs(x) - half_, 0.0), y)) - w * 0.29;
  float aa = w * 0.05;
  float pink = (1.0 - smoothstep(-aa, aa, d));
  float casing = (1.0 - smoothstep(-w * 0.02, w * 0.2, d)) * 0.5;
  vec3 col = mix(vec3(0.055, 0.043, 0.047), vec3(1.0, 0.627, 0.82), pink);
  float a = max(pink, casing);
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
