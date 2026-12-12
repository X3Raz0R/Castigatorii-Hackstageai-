/** Create your moment: everything people left here, covering the whole ring. */
import { Color, Group, Scene } from 'three';
import { Card } from '../card.ts';
import type { Photo } from '../photos.ts';
import type { Place } from '../throws.ts';
import { seeded } from '../worlds/kit.ts';
import { WindowCamera } from '../worlds/world.ts';
import type { Eye, World } from '../worlds/world.ts';
import { assign, pack } from './pack.ts';

const EVERY_S = 34;
const MOVE_S = 1.5;
/** Between tiles, in stage units. */
const GAP = 0.011;

interface Tile {
  card: Card;
  photo: Photo;
  from: Place;
  to: Place;
  /** Seconds into the move; negative while it waits for its turn. */
  clock: number;
  /** Swapped in half way through a flip. */
  next: Photo | null;
  hero: boolean;
  dying: boolean;
}

const ease = (p: number): number => (p < 0.5 ? 8 * p ** 4 : 1 - (-2 * p + 2) ** 4 / 2);

export class Mosaic implements World {
  readonly scene = new Scene();
  readonly camera: WindowCamera;
  readonly toned = false;
  readonly glow: [number, number, number] = [0.9, 0.7, 0.55];

  /** Newest first. */
  private photos: Photo[] = [];
  private samples: Photo[] = [];
  private tiles: Tile[] = [];
  private wait = EVERY_S;
  private seed = Math.floor(Math.random() * 1e6);
  /** A photo still in the air: its place is kept empty. */
  private expected: string | null = null;
  private readonly onShuffle: () => void;

  constructor(onShuffle: () => void) {
    this.onShuffle = onShuffle;
    this.scene.background = new Color('#0E0B0C');
    const rig = new Group();
    this.scene.add(rig);
    this.camera = new WindowCamera(rig, 1, 3.5, 20);
  }

  get newest(): Photo | null {
    return this.photos[0] ?? null;
  }

  setSamples(samples: Photo[]): void {
    this.samples = samples;
    this.shuffle(true);
  }

  setPhotos(newestFirst: Photo[], instant: boolean): void {
    this.photos = newestFirst;
    this.shuffle(instant);
  }

  /** Makes room for a photo that is being shown right now. */
  expect(photo: Photo): () => Place {
    this.expected = photo.id;
    this.photos = [photo, ...this.photos.filter((p) => p.id !== photo.id)];
    this.shuffle(false);
    return () => {
      const t = this.tiles.find((x) => x.hero);
      return t ? { ...t.to, z: 0.004 } : { x: 0, y: 0, z: 0, w: 0.5, h: 0.6, turn: 0 };
    };
  }

  arrived(photo: Photo): void {
    if (this.expected !== photo.id) return;
    this.expected = null;
    this.wait = EVERY_S;
    for (const t of this.tiles) t.card.visible = true;
  }

  remove(id: string): void {
    this.photos = this.photos.filter((p) => p.id !== id);
    if (this.expected === id) this.expected = null;
    // Off the screen this very frame; the others close the gap afterwards.
    for (const t of this.tiles) if (t.photo.id === id || t.next?.id === id) this.kill(t);
    this.tiles = this.tiles.filter((t) => t.card.parent);
    this.shuffle(false);
  }

  private kill(t: Tile): void {
    t.card.dispose();
  }

  /** The people's photos first. Samples only fill what is left, and leave as the wall grows. */
  private cast(rnd: () => number): Photo[] {
    const own = [...this.photos];
    // Beyond what fits, the newest stay and the rest take turns.
    const turns = own.splice(14).sort(() => rnd() - 0.5);
    const real = [...own, ...turns];
    // Of those, the festival's own pictures first.
    const last = (p: Photo): number => (p.id.startsWith('sample-nibiru-') ? 0 : 1);
    const fill = [...this.samples].sort(() => rnd() - 0.5).sort((a, b) => last(a) - last(b)).slice(0, Math.max(0, 40 - real.length));
    return [...real, ...fill];
  }

  shuffle(instant: boolean): void {
    this.wait = EVERY_S;
    // Cut short: while the mosaic is hidden nothing else would ever clear them.
    for (const t of this.tiles) if (t.dying) this.kill(t);
    const rnd = seeded(this.seed++);
    const cast = this.cast(rnd);
    if (!cast.length) return;
    const { grid, slots } = pack(cast.length, cast[0].aspect, rnd);
    const who = assign(
      slots,
      cast.map((p) => p.aspect),
      rnd,
    );
    const cell = 2.02 / grid;
    const pool = this.tiles.filter((t) => !t.dying);
    const next: Tile[] = [];

    const take = (match: (t: Tile) => boolean, at: Place): Tile | undefined => {
      let best = -1;
      let bestD = Infinity;
      pool.forEach((t, i) => {
        if (!match(t)) return;
        const d = Math.hypot(t.to.x - at.x, t.to.y - at.y);
        if (d < bestD) [best, bestD] = [i, d];
      });
      return best < 0 ? undefined : pool.splice(best, 1)[0];
    };

    const jobs = slots.map((s, i) => ({
      photo: cast[who[i]],
      hero: i === 0,
      to: {
        x: (s.x + s.w / 2 - grid / 2) * cell,
        y: (s.y + s.h / 2 - grid / 2) * cell,
        z: i === 0 ? 0.03 : s.w * s.h > 3 ? 0.012 : 0,
        w: s.w * cell - GAP,
        h: s.h * cell - GAP,
        turn: 0,
      } satisfies Place,
    }));
    // First the photos that stay travel to their new place; then free tiles turn over.
    const travellers = jobs.map((j) => take((t) => t.photo.id === j.photo.id, j.to));
    jobs.forEach((j, i) => {
      const stays = travellers[i];
      const t = stays ?? (j.hero ? undefined : take(() => true, j.to));
      const now = t ? this.placeOf(t) : { ...j.to, w: 0.001, h: 0.001, z: 0.05 };
      const card = t?.card ?? new Card(j.photo, j.hero, { radius: 0.02, border: 0 });
      if (!t) this.scene.add(card);
      const tile: Tile = {
        card,
        photo: j.photo,
        from: instant ? j.to : now,
        to: j.to,
        clock: instant ? MOVE_S : -(Math.hypot(j.to.x, j.to.y) * 0.5 + rnd() * 0.16),
        next: stays || !t || instant ? null : j.photo,
        hero: j.hero,
        dying: false,
      };
      if (tile.next) tile.photo = t!.photo;
      else card.setPhoto(j.photo, j.hero);
      card.visible = !(j.hero && this.expected === j.photo.id);
      next.push(tile);
    });
    for (const t of pool) {
      if (instant) this.kill(t);
      else next.push({ ...t, from: this.placeOf(t), to: { ...t.to, w: 0.001, h: 0.001 }, clock: -0.1, next: null, hero: false, dying: true });
    }
    this.tiles = next;
    if (!instant) this.onShuffle();
  }

  private placeOf(t: Tile): Place {
    const p = t.card.position;
    return { x: p.x, y: p.y, z: p.z, w: t.card.scale.x, h: t.card.scale.y, turn: 0 };
  }

  update(dt: number, _t: number, eye: Eye): void {
    this.camera.look(eye.x * 0.16, eye.y * 0.1);
    if (this.expected === null) this.wait -= dt;
    if (this.wait <= 0) this.shuffle(false);
    let gone = false;
    for (const t of this.tiles) {
      t.clock = Math.min(MOVE_S, t.clock + dt);
      const p = Math.max(0, t.clock / MOVE_S);
      const e = ease(p);
      const mix = (a: number, b: number): number => a + (b - a) * e;
      const far = Math.hypot(t.to.x - t.from.x, t.to.y - t.from.y);
      const arc = Math.sin(p * Math.PI);
      // Big moves rise higher, and bend a little on the way.
      const bend = arc * far * 0.12;
      t.card.position.set(
        mix(t.from.x, t.to.x) - (t.to.y - t.from.y) * bend,
        mix(t.from.y, t.to.y) + (t.to.x - t.from.x) * bend,
        mix(t.from.z, t.to.z) + arc * Math.min(0.5, 0.06 + far * 0.3),
      );
      const w = mix(t.from.w, t.to.w);
      const h = mix(t.from.h, t.to.h);
      t.card.setSize(w, h);
      t.card.set('radius', Math.min(0.03, Math.min(w, h) * 0.09));
      if (t.next) {
        t.card.rotation.y = e < 0.5 ? e * Math.PI : (e - 1) * Math.PI;
        if (e >= 0.5) {
          t.card.setPhoto(t.next, false);
          t.photo = t.next;
          t.next = null;
          t.card.userData.turning = true;
        }
      } else if (t.card.userData.turning) {
        t.card.rotation.y = (e - 1) * Math.PI;
        if (p >= 1) t.card.userData.turning = false;
      } else t.card.rotation.y = 0;
      if (t.dying && p >= 1) {
        this.kill(t);
        gone = true;
      }
    }
    if (gone) this.tiles = this.tiles.filter((t) => t.card.parent);
  }
}
