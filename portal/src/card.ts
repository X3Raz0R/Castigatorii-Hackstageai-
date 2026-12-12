/** A photo as a thing: rounded print with a thin edge, optional round second camera, a back. */
import { Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector2, VideoTexture } from 'three';
import type { Photo } from './photos.ts';

const geometry = new PlaneGeometry(1, 1);

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vView;
  varying vec2 vStage;
  void main() {
    vUv = uv;
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vView = -p.xyz;
    vStage = (modelMatrix * vec4(position, 1.0)).xy;
    gl_Position = projectionMatrix * p;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform sampler2D insetMap;
  uniform float mapAspect, insetAspect, hasInset, radius, border, opacity, bright, video, flat2d, clip;
  uniform vec2 size;
  uniform vec3 paper, back;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vView;
  varying vec2 vStage;

  float box(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }
  vec3 cover(sampler2D t, float ta, vec2 uv, float a) {
    vec2 s = a > ta ? vec2(1.0, ta / a) : vec2(a / ta, 1.0);
    vec2 p = (uv - 0.5) * s + 0.5;
    return texture2D(t, vec2(p.x, 1.0 - p.y), -0.6).rgb; // a touch sharper than the safe choice
  }
  void main() {
    vec2 p = (vUv - 0.5) * size;
    float d = box(p, size * 0.5, radius);
    float aa = fwidth(d);
    float alpha = (1.0 - smoothstep(-aa, 0.0, d)) * opacity;
    // Inside the ring: cut by the opening itself.
    if (clip > 0.5) alpha *= 1.0 - smoothstep(0.998, 1.002, length(vStage));
    if (alpha < 0.004) discard;

    vec3 col;
    vec3 n = normalize(vNormalView);
    if (gl_FrontFacing) {
      vec2 inner = size - border * 2.0;
      col = cover(map, mapAspect, p / inner + 0.5, inner.x / inner.y);
      // three only decodes video colours in its own materials.
      if (video > 0.5) col = mix(col / 12.92, pow((col + 0.055) / 1.055, vec3(2.4)), step(0.04045, col));
      float edge = box(p, inner * 0.5, max(radius - border, 0.0));
      col = mix(col, paper, smoothstep(-aa, 0.0, edge) * step(0.0001, border));
      if (hasInset > 0.5) {
        float r = min(size.x, size.y) * 0.17;
        vec2 c = vec2(-inner.x, inner.y) * 0.5 + vec2(1.0, -1.0) * r * 1.32;
        float ring = length(p - c) - r;
        vec3 ins = cover(insetMap, insetAspect, (p - c) / (2.0 * r) + 0.5, 1.0);
        col = mix(col, ins, 1.0 - smoothstep(-aa, 0.0, ring));
        col = mix(col, paper, 1.0 - smoothstep(0.0, aa, abs(ring) - r * 0.035));
      }
    } else {
      n = -n;
      float m = min(size.x, size.y);
      col = mix(back, paper * 0.5, 1.0 - smoothstep(0.0, aa, abs(length(p) - m * 0.24) - m * 0.018));
    }
    // A soft window light that sweeps over the print as it turns.
    vec3 v = normalize(vView);
    float facing = abs(dot(n, v));
    float gloss = pow(max(dot(reflect(-v, n), normalize(vec3(0.25, 0.75, 0.6))), 0.0), 26.0);
    vec3 lit = col * mix(0.38, 1.0, smoothstep(0.15, 0.95, facing)) * bright + gloss * 0.3 * (1.0 - smoothstep(0.97, 1.0, facing));
    // At rest the photo is shown exactly as it was taken.
    gl_FragColor = vec4(mix(lit, col, flat2d), alpha);
    #include <colorspace_fragment>
  }
`;

export interface CardLook {
  radius: number;
  border: number;
}

export class Card extends Mesh<PlaneGeometry, ShaderMaterial> {
  constructor(photo: Photo, sharp: boolean, look: CardLook) {
    super(
      geometry,
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
        uniforms: {
          map: { value: null },
          insetMap: { value: null },
          mapAspect: { value: 1 },
          insetAspect: { value: 1 },
          hasInset: { value: 0 },
          video: { value: 0 },
          flat2d: { value: 0 },
          clip: { value: 0 },
          radius: { value: look.radius },
          border: { value: look.border },
          opacity: { value: 1 },
          bright: { value: 1 },
          size: { value: new Vector2(1, 1) },
          paper: { value: new Color('#F3E8D8') },
          back: { value: new Color('#2A2225') },
        },
      }),
    );
    this.setPhoto(photo, sharp);
  }

  setPhoto(photo: Photo, sharp: boolean): void {
    const u = this.material.uniforms;
    u.map.value = sharp ? photo.full : photo.thumb;
    u.video.value = u.map.value instanceof VideoTexture ? 1 : 0;
    u.insetMap.value = photo.inset;
    u.mapAspect.value = photo.aspect;
    u.insetAspect.value = photo.insetAspect;
    u.hasInset.value = photo.inset ? 1 : 0;
  }

  setSize(w: number, h: number): void {
    this.scale.set(w, h, 1);
    (this.material.uniforms.size.value as Vector2).set(w, h);
  }

  set(name: 'opacity' | 'bright' | 'radius' | 'border' | 'flat2d' | 'clip', value: number): void {
    this.material.uniforms[name].value = value;
  }

  dispose(): void {
    this.removeFromParent();
    this.material.dispose();
  }
}

/** Largest card of this aspect whose corners stay `reach` from the centre. */
export function fitInCircle(aspect: number, reach: number): { w: number; h: number } {
  const h = (2 * reach) / Math.hypot(aspect, 1);
  return { w: h * aspect, h };
}
