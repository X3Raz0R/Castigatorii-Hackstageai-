import { NoBlending, ShaderMaterial } from 'three';
import type { IUniform, Texture, WebGLRenderTarget, WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Person } from '../people.ts';

/** Both lie turned as the camera gives them: uv = 0.5 - p * 0.5 for a point p of the mirror (-1..1, y up). */
export interface Inputs {
  frame: { value: Texture | null };
  /** Cloth, skin, hair, person in r g b a, edges refined; 768 x 768, new with every camera picture (about 20 a second). */
  fine: Texture;
}

export interface Shot {
  /** The finished picture with everything worn and held, as seen in the mirror: uv = p * 0.5 + 0.5. Alpha 1: added by us, 0: filmed. */
  lens: Texture;
  size: number;
  t: number;
  /** Seconds since the effect last drew. */
  dt: number;
  people: readonly Person[];
  /** Height of the moving line of a change of look, -1.5..1.1: the effect shows above it only. */
  line: number;
  /** Left of this x the picture stays untouched (-2: nowhere). */
  split: number;
  accent: string;
}

export interface Effect {
  /** Compiles and draws everything once, before the show. */
  warm(renderer: WebGLRenderer): void;
  run(renderer: WebGLRenderer, shot: Shot, out: WebGLRenderTarget): void;
  /** Not on the glass any more: forget trails, so none of them shows up next time. */
  rest(): void;
}

const CORNERS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** One shader over a whole picture. */
export class Pass {
  private readonly quad: FullScreenQuad;
  readonly uniforms: Record<string, IUniform>;

  constructor(shader: string, uniforms: Record<string, IUniform>) {
    this.uniforms = uniforms;
    this.quad = new FullScreenQuad(new ShaderMaterial({ vertexShader: CORNERS, fragmentShader: shader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false }));
  }

  draw(renderer: WebGLRenderer, out: WebGLRenderTarget): void {
    renderer.setRenderTarget(out);
    this.quad.render(renderer);
    renderer.setRenderTarget(null);
  }
}
