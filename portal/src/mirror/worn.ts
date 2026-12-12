/** Things worn on a filmed head. One unit is half the distance between the outer corners of the eyes, the origin lies between the eyes, +z towards the viewer. */
import type { Group } from 'three';
import type { Person } from './people.ts';
import { makeCasti } from './worn/casti.ts';
import { makeCoroana } from './worn/coroana.ts';
import { makeFlori } from './worn/flori.ts';
import { makeFluturi } from './worn/fluturi.ts';

export type WornKind = 'flori' | 'casti' | 'fluturi' | 'coroana';

export interface Worn {
  /** Placed, turned and sized on the head by the mirror, every frame. */
  root: Group;
  /** Every frame. `dt` 0: the rehearsal before the show. */
  act(p: Person, t: number, dt: number): void;
}

const makers: Record<WornKind, (slot: number) => Worn> = { flori: makeFlori, casti: makeCasti, fluturi: makeFluturi, coroana: makeCoroana };

/** `slot`: which of the people, for a variant of their own. */
export const makeWorn = (kind: WornKind, slot: number): Worn => makers[kind](slot);
