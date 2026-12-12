/**
 * The few materials of the scene. Everything is shaded directly in display
 * colour: a dim warm sky, one soft key light, plus the baked lamp light read at
 * the foot of each vertex. No three.js lights, shadows or tone mapping.
 */
import * as THREE from 'three';
import { PORTAL_CELLS } from './portalArt';
import { BAKE_HALF } from './light';

export const BG = new THREE.Color(0x0e / 255, 0x0b / 255, 0x0c / 255);

export interface SceneUniforms {
  uTime: { value: number };
  uLight: { value: THREE.Texture | null };
  /** Camera position in scene metres. */
  uEye: { value: THREE.Vector3 };
  /** Pixels covered by one metre at distance 1 (points are sized in metres). */
  uPx: { value: number };
}

export function sceneUniforms(light: THREE.Texture): SceneUniforms {
  return { uTime: { value: 0 }, uLight: { value: light }, uEye: { value: new THREE.Vector3() }, uPx: { value: 1 } };
}

/** 0 in the festival, 1 where everything has sunk into the background. */
export const FADE = /* glsl */ `
float festFade(vec2 p) {
  vec2 q = (p - vec2(110.0, -4.0)) / vec2(545.0, 360.0);
  return smoothstep(0.62, 1.0, length(q));
}
const vec3 BG = vec3(${BG.r.toFixed(4)}, ${BG.g.toFixed(4)}, ${BG.b.toFixed(4)});
`;

const BAKE = /* glsl */ `
vec2 bakeUv(vec2 p) { return vec2(p.x, -p.y) / ${(BAKE_HALF * 2).toFixed(1)} + 0.5; }
`;

const base = (u: SceneUniforms, params: THREE.ShaderMaterialParameters & { uniforms?: Record<string, THREE.IUniform> }): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ ...params, uniforms: { ...u, ...params.uniforms } });

// ────────────────────────── solid things ─────────────────────────────

const SOLID_V = /* glsl */ `
attribute vec4 tint;
uniform sampler2D uLight;
uniform float uTime;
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
    float seed = fract(instanceMatrix[3].x * 0.731 + instanceMatrix[3].y * 0.417);
    #ifdef DANCE
      p.z += abs(sin(uTime * (3.2 + seed * 1.4) + seed * 40.0)) * 0.34 * step(0.0, instanceMatrix[3].z + 0.5);
    #endif
    #ifdef SWAY
      p.xy += sin(uTime * 0.9 + seed * 30.0) * 0.05 * position.z;
    #endif
  #endif
  #ifdef USE_INSTANCING_COLOR
    vTint.rgb *= instanceColor;
  #endif
  vec4 w = modelMatrix * p;
  vP = w.xyz;
  vN = mat3(modelMatrix) * n;
  #ifdef USE_INSTANCING
    vec2 foot = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xy;
  #else
    vec2 foot = w.xy + vN.xy * 3.0;
  #endif
  vPool = texture2D(uLight, bakeUv(foot)).rgb * exp(-w.z / 22.0);
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

const SOLID_F = /* glsl */ `
varying vec4 vTint;
varying vec3 vN;
varying vec3 vP;
varying vec3 vPool;
${FADE}
void main() {
  vec3 n = normalize(vN);
  vec3 sky = mix(vec3(0.17, 0.14, 0.13), vec3(0.40, 0.36, 0.36), n.z * 0.5 + 0.5);
  float key = max(dot(n, normalize(vec3(0.62, 0.30, 0.55))), 0.0);
  vec3 lamp = vPool * (0.95 + 0.35 * n.z);
  float foot = mix(0.62, 1.0, smoothstep(0.0, 2.6, vP.z));
  vec3 lit = vTint.rgb * (sky + key * vec3(0.34, 0.29, 0.25) + lamp * 1.25) * foot;
  vec3 col = mix(lit, vTint.rgb, vTint.a);
  gl_FragColor = vec4(mix(col, BG, festFade(vP.xy)), 1.0);
}
`;

export const solid = (u: SceneUniforms, defines: Record<string, number> = {}, side: THREE.Side = THREE.FrontSide): THREE.ShaderMaterial =>
  base(u, { vertexShader: SOLID_V, fragmentShader: SOLID_F, defines, side });

// ────────────────────────── brushed metal ────────────────────────────

/** The portal rings: streaky highlights that slide as the camera moves. `tint.a` = angle round the ring. */
export const metal = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
attribute vec4 tint;
uniform sampler2D uLight;
varying vec3 vN; varying vec3 vP; varying vec3 vPool; varying vec4 vTint;
${BAKE}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz; vN = normal; vTint = tint;
  vPool = texture2D(uLight, bakeUv(w.xy)).rgb * exp(-w.z / 26.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uEye;
varying vec3 vN; varying vec3 vP; varying vec3 vPool; varying vec4 vTint;
${FADE}
float h(float x) { return fract(sin(x * 91.7) * 4375.5); }
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uEye - vP);
  vec3 r = reflect(-v, n);
  float a = vTint.a * 420.0;
  float grain = mix(h(floor(a)), h(floor(a) + 1.0), fract(a)) * 0.16 + h(floor(a * 0.13)) * 0.1;
  float horizon = exp(-abs(r.z - 0.12) * 5.0);
  float above = smoothstep(-0.2, 0.9, r.z);
  vec3 env = vec3(0.16, 0.135, 0.125) + vec3(1.0, 0.76, 0.52) * horizon * 0.62 + vec3(0.42, 0.39, 0.39) * above;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 col = vTint.rgb * (env * (0.82 + grain) + vPool * 0.9) + rim * vec3(0.20, 0.16, 0.13);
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
  float grain = noise(mod(vP, 512.0) * 0.9) * 0.6 + noise(mod(vP, 512.0) * 3.1) * 0.4;
  gl_FragColor = vec4(g * (0.82 + grain * 0.36), 1.0);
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
${FADE}
void main() { gl_FragColor = vec4(BG, festFade(vP)); }`,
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
float shore(float y) { return 338.0 + sin(y / 140.0) * 9.0 + sin(y / 47.0) * 3.0; }
void main() {
  float swash = sin(uTime * 0.55 + vP.y * 0.018) * 2.2 + noise(vec2(vP.y * 0.09, uTime * 0.12)) * 3.4;
  float d = vP.x - shore(vP.y) - swash + 2.0;
  if (d < 0.0) discard;
  float depth = smoothstep(0.0, 60.0, d);
  vec3 col = mix(vec3(0.135, 0.205, 0.205), vec3(0.030, 0.060, 0.072), depth);

  // Long swells, broken by noise; the side towards the festival catches its light.
  float n = noise(vec2(vP.y * 0.035, d * 0.10 - uTime * 0.10));
  float wave = sin(d * 0.30 - uTime * 0.75 + n * 2.6 + sin(vP.y * 0.021) * 1.5);
  float crest = smoothstep(0.72, 1.0, wave);
  float warm = exp(-d / 46.0);
  // Crests come and go along their length instead of drawing contour lines.
  crest *= smoothstep(0.30, 0.78, noise(vec2(vP.y * 0.045 + 31.0, d * 0.035 - uTime * 0.05)));
  col += crest * mix(vec3(0.022, 0.036, 0.04), vec3(0.30, 0.215, 0.14), warm) * (0.35 + n);

  // Glints of the lamps on the water.
  vec2 gp = vec2(vP.y * 0.55, d * 1.5 - uTime * 1.3);
  vec2 cell = fract(gp) - 0.5;
  float glint = step(0.94, hash(floor(gp))) * smoothstep(0.2, 0.9, sin(uTime * 1.7 + hash(floor(gp) + 7.0) * 40.0)) * smoothstep(0.5, 0.0, length(cell * vec2(1.0, 1.6)));
  col += glint * vec3(1.0, 0.72, 0.42) * exp(-d / 55.0) * 0.8;

  // Foam: the lip at the sand and two bands rolling in.
  float lace = noise(vP * 0.55 + vec2(0.0, uTime * 0.10)) * 0.65 + noise(vP * 1.7) * 0.45;
  float lip = smoothstep(2.6, 0.0, d) * smoothstep(0.18, 0.62, lace + 0.25);
  float roll = fract(uTime * 0.035);
  float bands = 0.0;
  for (int k = 0; k < 2; k++) {
    float at = mix(34.0, 3.0, fract(roll + float(k) * 0.5));
    float w = 1.1 + (34.0 - at) * 0.05;
    float wob = (noise(vec2(vP.y * 0.05 + float(k) * 9.0, uTime * 0.07)) - 0.5) * 12.0;
    bands += smoothstep(w, 0.0, abs(d - at - wob)) * smoothstep(0.42, 0.85, lace) * smoothstep(34.0, 24.0, at);
  }
  col = mix(col, vec3(0.80, 0.735, 0.665), clamp(lip * 0.85 + bands * 0.62, 0.0, 1.0));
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
${FADE}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  float size = tint.a * 12.75 * uPx / gl_Position.w;
  float twinkle = 0.86 + 0.14 * sin(uTime * 1.6 + position.x * 1.7 + position.y * 2.3);
  float small = clamp(size / 5.0, 0.0, 1.0);
  gl_PointSize = max(size, 5.0);
  vC = vec4(tint.rgb, twinkle * mix(0.42, 1.0, small) * (1.0 - festFade(w.xy)));
}`,
    fragmentShader: /* glsl */ `
varying vec4 vC;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = smoothstep(0.46, 0.10, d);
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

/** LED walls: one slow abstract picture (a planet rising over bands of light) across all screens. */
export const led = (u: SceneUniforms): THREE.ShaderMaterial =>
  base(u, {
    vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec2 vP;
void main() { vUv = uv; vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec2 vP;
${FADE}
void main() {
  // vUv.x runs across the whole stage, -1..1; vUv.y 0..1.
  vec2 p = vec2(vUv.x * 1.7, vUv.y * 1.15 - 0.42);
  float t = uTime * 0.35;
  vec3 col = mix(vec3(0.36, 0.10, 0.09), vec3(0.98, 0.50, 0.25), smoothstep(-0.5, 0.75, p.y + 0.12 * sin(p.x * 3.0 + t)));
  float band = sin(p.y * 22.0 + sin(p.x * 2.6 - t * 1.6) * 2.4 - t * 3.0);
  col += smoothstep(0.55, 1.0, band) * vec3(0.55, 0.30, 0.16) * smoothstep(0.35, -0.5, p.y);
  float r = length(p - vec2(0.0, 0.14 + 0.04 * sin(t)));
  col = mix(col, vec3(1.0, 0.90, 0.74), smoothstep(0.34, 0.32, r));
  float el = length((p - vec2(0.0, 0.14 + 0.04 * sin(t))) * vec2(0.56, 2.6) * mat2(0.97, 0.24, -0.24, 0.97));
  float ring = smoothstep(0.045, 0.0, abs(el - 0.36)) * (1.0 - smoothstep(0.34, 0.30, r) * step(0.14, p.y));
  col = mix(col, vec3(1.0, 0.74, 0.62), ring);
  col *= 0.94 + 0.06 * sin(uTime * 5.0);
  gl_FragColor = vec4(mix(col, BG, festFade(vP)), 1.0);
}`,
    side: THREE.DoubleSide,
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
  float edge = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x);
  float len = (1.0 - vUv.y) * (1.0 - vUv.y);
  gl_FragColor = vec4(vC * edge * len * 0.30, 1.0);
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
  vec2 shift = vec2(dot(v, vSide), v.z - 0.5) / facing * 0.075;
  vec2 p = (vUv - 0.5) * 0.80 - shift + 0.5;
  p = clamp(p, 0.004, 0.996);
  vec3 col = texture2D(uAtlas, (vCell + vec2(p.x, 1.0 - p.y)) / ${PORTAL_CELLS.toFixed(1)}).rgb;
  float r = length(vUv - 0.5) * 2.0;
  col *= 1.0 - 0.72 * smoothstep(0.78, 1.0, r);
  col *= 0.98 + 0.04 * sin(uTime * 1.3 + vCell.x * 3.0 + vCell.y * 5.0);
  gl_FragColor = vec4(mix(col * 1.08, BG, festFade(vP.xy)), 1.0);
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
  float pink = smoothstep(aa, -aa, d);
  float casing = smoothstep(w * 0.2, -w * 0.02, d) * 0.5;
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
