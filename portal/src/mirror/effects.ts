/** Effects over the whole picture, as in a phone's filters: they know where the people are. */
import type { Texture, WebGLRenderTarget, WebGLRenderer } from 'three';
import { makeCaseta } from './effects/caseta.ts';
import { makeDesen } from './effects/desen.ts';
import { makeEcou } from './effects/ecou.ts';
import { makeNeon } from './effects/neon.ts';
import type { Effect, Shot } from './effects/pass.ts';
import { makeStele } from './effects/stele.ts';

export type EffectKind = 'neon' | 'ecou' | 'desen' | 'stele' | 'caseta';

export class Effects {
  private readonly all: Record<EffectKind, Effect>;
  private on: EffectKind | null = null;

  constructor(frame: { value: Texture | null }, fine: Texture) {
    const inputs = { frame, fine };
    this.all = { neon: makeNeon(inputs), ecou: makeEcou(inputs), desen: makeDesen(inputs), stele: makeStele(inputs), caseta: makeCaseta(inputs) };
  }

  warm(renderer: WebGLRenderer): void {
    for (const e of Object.values(this.all)) e.warm(renderer);
  }

  /** Null: no effect on the glass now. */
  use(kind: EffectKind | null): void {
    if (kind === this.on) return;
    if (this.on) this.all[this.on].rest();
    this.on = kind;
  }

  run(renderer: WebGLRenderer, kind: EffectKind, shot: Shot, out: WebGLRenderTarget): void {
    this.use(kind);
    this.all[kind].run(renderer, shot, out);
  }
}
