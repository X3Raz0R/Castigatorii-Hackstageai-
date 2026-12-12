/** One photo of the logo's portal: a paper note with the picture on it, stuck to the wall by its top edge. */
import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2, VideoTexture } from 'three';
import type { Photo } from '../photos.ts';
import { PAPERS } from './pile.ts';
import { GROUND, light } from './tile.ts';

const geometry = new PlaneGeometry(1, 1);
/** Faces sit above the middle of a photo. */
const LOOK_AT = 0.46;
/** Room round the note for its shadow: in the air, and on the wall. */
const MARGIN = [0.07, 0.045];

/** Soft office colours; the yellow one twice, as in any pack. */
const PAPER = ['#ffe36a', '#ffe36a', '#ff9fc3', '#8fd7f4', '#b8eb7b', '#ffb96c', '#cdb9f6', '#fff6e8'].map((c) => new Color(c));
if (PAPER.length !== PAPERS) throw new Error('pile.ts counts the papers of note.ts');

const fragmentShader = /* glsl */ `
  ${GROUND}
  uniform sampler2D map, insetMap;
  uniform float aspect, insetAspect, hasInset, video, land, lift, opacity, veil, wave, seed;
  uniform vec2 size;
  uniform vec3 paper;
  varying vec2 vP;
  varying vec2 vW;
  varying float vFace;

  float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r; }
  vec2 cover(float ta, vec2 p, vec2 b, float look) {
    vec2 s = b.x / b.y > ta ? vec2(1.0, ta * b.y / b.x) : vec2(b.x / b.y / ta, 1.0);
    float top = clamp(look - s.y * 0.5, 0.0, 1.0 - s.y);
    return clamp(vec2(p.x / b.x * s.x + 0.5, top + (0.5 - p.y / b.y) * s.y), 0.002, 0.998);
  }
  vec3 decode(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }

  void main() {
    vec2 half_ = size * 0.5;
    float d = box(vP, half_, 0.005);
    float aa = max(fwidth(d), 1e-4);
    float body = 1.0 - smoothstep(-aa, 0.0, d);
    float r = length(vW);

    // The glue holds the top; one of the lower corners stands off the wall.
    float side = seed > 0.5 ? 1.0 : -1.0;
    float curl = clamp(1.0 - length(vP - vec2(side * half_.x, -half_.y)) / (size.x * 0.62), 0.0, 1.0);

    // Paper: grained, a touch darker where it is pressed on, lit where it lifts.
    float up = (vP.y + half_.y) / size.y;
    vec3 col = paper * (0.95 + 0.07 * vnoise(vP * 110.0 + seed * 37.0));
    col *= 0.93 + 0.09 * smoothstep(1.0, 0.72, up);
    col *= 1.0 + 0.13 * sin(curl * 3.14159) - 0.12 * smoothstep(0.72, 1.0, curl);

    // The picture, printed with a margin and room to hold it by.
    float m = size.x * 0.055;
    float foot = size.x * 0.15;
    vec2 win = vec2(half_.x - m, half_.y - (m + foot) * 0.5);
    vec2 q = vP - vec2(0.0, (foot - m) * 0.5);
    float e = box(q, win, 0.003);
    float ea = max(fwidth(e), 1e-4);
    vec3 pic = texture2D(map, cover(aspect, q, win * 2.0, ${LOOK_AT.toFixed(2)}), -0.6).rgb;
    // three only decodes video colours in its own materials.
    if (video > 0.5) pic = decode(pic);
    if (hasInset > 0.5) {
      float s = size.x * 0.3;
      vec2 iq = q - vec2(-win.x + s * 0.62, -win.y + s * 0.62);
      float ie = box(iq, vec2(s * 0.5), 0.008);
      float ia = max(fwidth(ie), 1e-4);
      vec3 ins = texture2D(insetMap, cover(insetAspect, iq, vec2(s), 0.45), -0.6).rgb;
      pic = mix(pic, paper, 1.0 - smoothstep(0.003, 0.003 + ia, ie));
      pic = mix(pic, ins, 1.0 - smoothstep(-ia, 0.0, ie));
    }
    pic *= 1.0 + 0.1 * sin(curl * 3.14159) - 0.1 * smoothstep(0.72, 1.0, curl);
    col = mix(col, pic, 1.0 - smoothstep(-ea, 0.0, e));

    // In the air it turns towards and away from the lamp, and its edge catches it.
    col *= mix(1.0, vFace, min(1.0, lift * 4.0));
    col += 0.2 * lift * (1.0 - smoothstep(0.0, 0.01, abs(d + 0.005)));

    if (land >= 1.0) {
      if (wave < 4.0) {
        // The wall is covered: light runs out from the middle, once.
        float g = (r - (wave - 0.5) * 0.62) * 6.0;
        float tail = exp(-g * g) * smoothstep(3.4, 2.2, wave) * step(0.5, wave);
        col = col * (1.0 + tail * 1.1) + (pale + 0.25) * tail * 0.32;
      }
      if (veil > 0.0) {
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 g = ground(vW);
        col = mix(col, mix(g * (0.55 + lum), g, 0.45), veil * mix(0.92, 0.3, smoothstep(0.35, 0.9, r)));
      }
    } else if (land > 0.0) {
      // The stage shades what stands behind the rim; a note that goes there takes the same shade.
      col *= 1.0 - 0.5 * smoothstep(0.93, 1.0, r) * land;
      body *= mix(1.0, 1.0 - smoothstep(0.998, 1.002, r), step(0.6, land));
    }

    // Its shadow: close under the glued edge, longer under the lifted corner and in the air.
    vec2 off = vec2(-0.004, 0.008) * (1.0 + lift * 2.6) * (1.0 + 1.6 * curl);
    float under = (1.0 - smoothstep(-0.012, 0.02 + 0.03 * lift + 0.012 * curl, box(vP + off, half_, 0.005))) * (0.4 + 0.1 * lift);
    if (land > 0.0 && land < 1.0) under *= 1.0 - step(0.6, land) * smoothstep(0.99, 1.0, r);
    float alpha = body + under * (1.0 - body);
    if (alpha * opacity < 0.004) discard;
    gl_FragColor = vec4(col * body / max(alpha, 1e-4), alpha * opacity);
    #include <colorspace_fragment>
  }
`;

const vertexShader = /* glsl */ `
  varying vec2 vP;
  varying vec2 vW;
  varying float vFace;
  uniform vec2 quad;
  void main() {
    vP = position.xy * quad;
    vec4 w = modelMatrix * vec4(vP, 0.0, 1.0);
    vW = w.xy;
    vec3 n = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
    vFace = clamp(0.55 + 0.45 * n.z + 0.5 * dot(n, vec3(-0.5, 0.7, 0.0)), 0.3, 1.25);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export interface NotePose {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  rx: number;
  ry: number;
  rz: number;
  /** 0 in the hand, 1 stuck to the wall. */
  land: number;
  /** 1 in the air, 0 on the wall. */
  lift: number;
}

export class Note extends Mesh<PlaneGeometry, ShaderMaterial> {
  readonly photo: Photo;

  constructor(photo: Photo, paper: number, seed: number) {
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
          // The small copy is plenty: a note is an eighth of the opening.
          map: { value: photo.thumb },
          insetMap: { value: photo.inset },
          aspect: { value: photo.aspect },
          insetAspect: { value: photo.insetAspect },
          hasInset: { value: photo.inset ? 1 : 0 },
          video: { value: photo.thumb instanceof VideoTexture ? 1 : 0 },
          paper: { value: PAPER[paper % PAPER.length] },
          seed: { value: seed },
          land: { value: 0 },
          lift: { value: 0 },
          opacity: { value: 1 },
          size: { value: new Vector2(1, 1) },
          quad: { value: new Vector2(1, 1) },
        },
      }),
    );
    this.photo = photo;
    this.frustumCulled = false;
  }

  pose(p: NotePose): void {
    const u = this.material.uniforms;
    this.position.set(p.x, p.y, p.z);
    this.rotation.set(p.rx, p.ry, p.rz);
    (u.size.value as Vector2).set(p.w, p.h);
    const m = MARGIN[p.lift === 0 ? 1 : 0] * 2;
    (u.quad.value as Vector2).set(p.w + m, p.h + m);
    u.land.value = p.land;
    u.lift.value = p.lift;
  }

  set opacity(v: number) {
    this.material.uniforms.opacity.value = v;
  }

  dispose(): void {
    this.removeFromParent();
    this.material.dispose();
  }
}
