/** One photo of the logo's portal: a 3:4 print in the air, a cell of its circle once it stands. */
import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4, VideoTexture } from 'three';
import type { Photo } from '../photos.ts';
import { NOISE } from '../worlds/kit.ts';
import { CORNER, GAP } from './layout.ts';
import type { Cell } from './layout.ts';

const geometry = new PlaneGeometry(1, 1);
/** Faces sit above the middle of a photo. Lower than in fill.ts: a cell shows less of it, and chins must fit. */
const LOOK_AT = 0.46;
/** Room round the print for its shadow. */
const MARGIN = 0.07;

/** Shared by every tile and by the ground itself. */
export const light = {
  base: { value: new Color() },
  deep: { value: new Color() },
  pale: { value: new Color() },
  time: { value: 0 },
  /** 0..1: the photos step back into the ground, so the logo can be read over them. */
  veil: { value: 0 },
  /** Seconds into the finale; far past it when there is none. */
  wave: { value: 99 },
};

export const GROUND = /* glsl */ `
  ${NOISE}
  uniform vec3 base, deep, pale;
  uniform float time;
  // A wall lit by one soft lamp from the upper left, with slow air in the light.
  vec3 ground(vec2 p) {
    vec2 lamp = vec2(-0.42 + sin(time * 0.11) * 0.08, 0.58 + cos(time * 0.09) * 0.05);
    float d = length((p - lamp) * vec2(1.0, 1.12));
    float air = vnoise(p * 1.5 + vec2(time * 0.035, -time * 0.02)) * 0.6 + vnoise(p * 3.1 - time * 0.03) * 0.4;
    vec3 c = mix(base, deep, smoothstep(0.25, 1.85, d + (air - 0.5) * 0.34));
    return mix(c, pale, exp(-d * d * 1.9) * (0.5 + 0.3 * air));
  }
  float cellD(vec2 p, vec4 c) {
    float r = length(p);
    float dr = max(r - c.y, c.x > 0.0 ? c.x - r : -1.0) + ${(GAP / 2).toFixed(4)};
    if (c.w > 3.1) return dr;
    vec2 e = vec2(cos(c.z), sin(c.z));
    float da = abs(dot(p, vec2(-e.y, e.x))) * cos(c.w) - dot(p, e) * sin(c.w) + ${(GAP / 2).toFixed(4)};
    vec2 q = vec2(dr, da) + ${CORNER.toFixed(4)};
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - ${CORNER.toFixed(4)};
  }
`;

const fragmentShader = /* glsl */ `
  ${GROUND}
  uniform sampler2D map, insetMap;
  uniform float aspect, insetAspect, hasInset, video, morph, lift, opacity, veil, wave;
  uniform vec2 size, at;
  uniform vec3 insetBox;
  uniform vec4 cell;
  varying vec2 vP;
  varying float vFace;

  float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r; }
  vec2 cover(float ta, vec2 p, vec2 b, float look) {
    vec2 s = b.x / b.y > ta ? vec2(1.0, ta * b.y / b.x) : vec2(b.x / b.y / ta, 1.0);
    float top = clamp(look - s.y * 0.5, 0.0, 1.0 - s.y);
    return clamp(vec2(p.x / b.x * s.x + 0.5, top + (0.5 - p.y / b.y) * s.y), 0.002, 0.998);
  }
  float shape(vec2 p) {
    float card = box(p, size * 0.5, 0.018);
    return morph <= 0.0 ? card : mix(card, cellD(p + at, cell), morph);
  }
  void main() {
    float d = shape(vP);
    float aa = max(fwidth(d), 1e-4);
    float body = 1.0 - smoothstep(-aa, 0.0, d);
    vec2 s = vP + at;
    float r = length(s);

    vec3 col = texture2D(map, cover(aspect, vP, size, ${LOOK_AT.toFixed(2)}), -0.6).rgb;
    // three only decodes video colours in its own materials.
    if (video > 0.5) col = mix(col / 12.92, pow((col + 0.055) / 1.055, vec3(2.4)), step(0.04045, col));
    if (hasInset > 0.5) {
      vec2 q = vP - insetBox.xy;
      float e = box(q, vec2(insetBox.z * 0.5), 0.02);
      float ia = fwidth(e);
      vec3 ins = texture2D(insetMap, cover(insetAspect, q, insetBox.zz, 0.45), -0.6).rgb;
      col = mix(col, vec3(0.9, 0.84, 0.76), 1.0 - smoothstep(0.004, 0.004 + ia, e));
      col = mix(col, ins, 1.0 - smoothstep(-ia, 0.0, e));
    }
    // In the air it turns towards and away from the lamp, and its edge catches it.
    col *= mix(1.0, vFace, min(1.0, lift * 4.0));
    col += 0.22 * lift * (1.0 - smoothstep(0.0, 0.012, abs(d + 0.006)));

    if (morph >= 1.0) {
      if (wave < 4.0) {
        // Light runs clockwise round each circle, the inner ones a little later.
        float go = (wave - (1.0 - min(cell.y, 1.0)) * 0.75) * 5.6;
        float a = mod(1.5708 - atan(s.y, s.x), 6.28318);
        float tail = 0.0;
        for (int i = -1; i < 2; i++) {
          float b = go - a - 6.28318 * float(i);
          tail += b < 0.0 ? exp(b * 9.0) : exp(-b * 1.5);
        }
        tail *= smoothstep(0.0, 1.6, go) * smoothstep(3.2, 2.2, wave);
        col = col * (1.0 + tail * 1.3) + (pale + 0.25) * tail * 0.4;
      }
      if (veil > 0.0) {
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 g = ground(s);
        col = mix(col, mix(g * (0.55 + lum), g, 0.45), veil * mix(0.92, 0.3, smoothstep(0.35, 0.9, r)));
      }
    } else if (morph > 0.0) {
      // The stage shades what stands behind the rim; a print that goes there takes the same shade.
      col *= 1.0 - 0.5 * smoothstep(0.93, 1.0, r) * morph;
      body *= mix(1.0, 1.0 - smoothstep(0.998, 1.002, r), step(0.6, morph));
    }
    float under = 0.0;
    if (lift > 0.0) under = (1.0 - smoothstep(-0.02, ${(MARGIN * 0.8).toFixed(3)}, shape(vP + vec2(-0.012, 0.022) * lift))) * 0.5 * lift;
    float alpha = body + under * (1.0 - body);
    if (alpha * opacity < 0.004) discard;
    gl_FragColor = vec4(col * body / max(alpha, 1e-4), alpha * opacity);
    #include <colorspace_fragment>
  }
`;

const vertexShader = /* glsl */ `
  varying vec2 vP;
  varying float vFace;
  uniform vec2 quad;
  void main() {
    vP = position.xy * quad;
    vec3 n = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
    vFace = clamp(0.55 + 0.45 * n.z + 0.5 * dot(n, vec3(-0.5, 0.7, 0.0)), 0.3, 1.25);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0.0, 1.0);
  }
`;

export interface TilePose {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  rx: number;
  ry: number;
  rz: number;
  /** 0 a print, 1 the cell's own shape. */
  morph: number;
  /** 1 in the air, 0 on the wall. */
  lift: number;
}

export class Tile extends Mesh<PlaneGeometry, ShaderMaterial> {
  readonly photo: Photo;

  constructor(photo: Photo) {
    super(
      geometry,
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        side: 2,
        uniforms: {
          ...light,
          // The small copy is plenty: a place is a fifth of the opening.
          map: { value: photo.thumb },
          insetMap: { value: photo.inset },
          aspect: { value: photo.aspect },
          insetAspect: { value: photo.insetAspect },
          hasInset: { value: photo.inset ? 1 : 0 },
          video: { value: photo.thumb instanceof VideoTexture ? 1 : 0 },
          morph: { value: 0 },
          lift: { value: 0 },
          opacity: { value: 1 },
          size: { value: new Vector2(1, 1) },
          quad: { value: new Vector2(1, 1) },
          at: { value: new Vector2() },
          insetBox: { value: new Vector3() },
          cell: { value: new Vector4() },
        },
      }),
    );
    this.photo = photo;
    this.frustumCulled = false;
  }

  pose(p: TilePose, cell: Cell): void {
    const u = this.material.uniforms;
    this.position.set(p.x, p.y, p.z);
    this.rotation.set(p.rx, p.ry, p.rz);
    (u.size.value as Vector2).set(p.w, p.h);
    const m = p.lift === 0 ? 0.01 : MARGIN * 2;
    (u.quad.value as Vector2).set(p.w + m, p.h + m);
    (u.at.value as Vector2).set(cell.x, cell.y);
    (u.cell.value as Vector4).set(cell.r0, cell.r1, cell.a, cell.half);
    u.morph.value = p.morph;
    u.lift.value = p.lift;
    // In the air the second camera sits in the print's own lower corner.
    const mix = (a: number, b: number): number => a + (b - a) * p.morph;
    const s = cell.inset.s;
    (u.insetBox.value as Vector3).set(mix(-p.w / 2 + s * 0.62, cell.inset.x), mix(-p.h / 2 + s * 0.62, cell.inset.y), s);
  }

  set opacity(v: number) {
    this.material.uniforms.opacity.value = v;
  }

  dispose(): void {
    this.removeFromParent();
    this.material.dispose();
  }
}
