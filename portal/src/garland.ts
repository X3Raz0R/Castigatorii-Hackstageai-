/** The last photos thrown here hang on a string across the top of the ring. */
import { CatmullRomCurve3, Group, Mesh, MeshBasicMaterial, TubeGeometry, Vector3 } from 'three';
import { Card } from './card.ts';
import type { Photo } from './photos.ts';
import type { Place } from './throws.ts';

const MAX = 7;
const HEIGHT = 0.235;
/** Order of the places on the string: the newest in the middle. */
const SEATS = [3, 4, 2, 5, 1, 6, 0];

interface Pegged {
  photo: Photo;
  card: Card;
  seat: number;
  swing: number;
  speed: number;
  waiting: boolean;
}

/** The string: fixed to the rim on both sides, sagging in the middle. k is -1..1. */
const along = (k: number): { x: number; y: number } => ({ x: k * 0.8, y: 0.585 - (1 - k * k) * 0.13 });

export class Garland extends Group {
  private items: Pegged[] = [];
  private shown = 1;
  private target = 1;
  private readonly rope: Mesh<TubeGeometry, MeshBasicMaterial>;

  constructor() {
    super();
    const pts = Array.from({ length: 13 }, (_, i) => {
      const { x, y } = along((i / 12) * 2 - 1);
      return new Vector3(x, y, -0.01);
    });
    this.rope = new Mesh(
      new TubeGeometry(new CatmullRomCurve3(pts), 60, 0.0028, 5),
      new MeshBasicMaterial({ color: '#d9c7b4', transparent: true, toneMapped: false }),
    );
    this.rope.renderOrder = -6;
    this.add(this.rope);
  }

  set active(on: boolean) {
    this.target = on ? 1 : 0;
  }

  private seatOf(i: number): { x: number; y: number } {
    const n = this.items.length;
    // With few photos they gather in the middle instead of hanging at the ends.
    const k = (SEATS[i] - 3) / 3.45;
    return along(k * Math.min(1, 0.72 + n * 0.04));
  }

  private size(photo: Photo): { w: number; h: number } {
    const k = Math.min(HEIGHT, 0.2 / photo.aspect);
    return { w: k * photo.aspect, h: k };
  }

  private peg(photo: Photo, waiting: boolean): Pegged {
    const card = new Card(photo, false, { radius: 0.008, border: 0.007 });
    card.renderOrder = -5;
    this.add(card);
    return { photo, card, seat: 0, swing: 0, speed: 0, waiting };
  }

  /** Fills the string from what is already on the wall, newest first. */
  fill(photos: Photo[]): void {
    for (const p of this.items) p.card.dispose();
    this.items = photos.slice(0, MAX).map((p) => this.peg(p, false));
    this.items.forEach((p, i) => {
      p.seat = SEATS[i];
      const { x, y } = this.seatOf(i);
      const { w, h } = this.size(p.photo);
      p.card.setSize(w, h);
      p.card.position.set(x, y - h / 2, -0.004);
    });
  }

  /** Keeps the middle free for a photo that is on its way. */
  expect(photo: Photo): () => Place {
    this.unpeg(photo.id);
    const item = this.peg(photo, true);
    item.card.visible = false;
    const { w, h } = this.size(photo);
    item.card.setSize(w, h);
    this.items.unshift(item);
    const { x, y } = this.seatOf(0);
    item.card.position.set(x, y - h / 2, -0.004);
    this.items.splice(MAX).forEach((p) => p.card.dispose());
    return () => ({ x, y: y - h / 2, z: 0, w, h, turn: 0 });
  }

  arrived(photo: Photo): void {
    const item = this.items.find((p) => p.photo.id === photo.id);
    if (!item) return;
    item.waiting = false;
    item.card.visible = true;
    this.shake(0.5);
  }

  unpeg(id: string): void {
    this.items = this.items.filter((p) => {
      if (p.photo.id === id) p.card.dispose();
      return p.photo.id !== id;
    });
  }

  shake(strength: number): void {
    this.items.forEach((p, i) => {
      p.speed += (i % 2 ? 1 : -1) * strength * (2 + Math.random() * 2);
    });
  }

  update(dt: number, t: number): void {
    this.shown += (this.target - this.shown) * (1 - Math.exp(-dt * 9));
    this.visible = this.shown > 0.01;
    this.rope.material.opacity = this.items.length ? this.shown * 0.85 : 0;
    this.items.forEach((p, i) => {
      const { x, y } = this.seatOf(i);
      const { h } = this.size(p.photo);
      p.speed += (-26 * p.swing - 1.5 * p.speed) * dt;
      p.swing += p.speed * dt;
      const a = p.swing * 0.4 + Math.sin(t * 0.9 + i * 1.9) * 0.022;
      const glide = 1 - Math.exp(-dt * 5);
      // It hangs from its top edge: turn around the peg, not the centre.
      const px = x + Math.sin(a) * h * 0.5;
      const py = y - Math.cos(a) * h * 0.5;
      p.card.position.x += (px - p.card.position.x) * glide;
      p.card.position.y += (py - p.card.position.y) * glide;
      p.card.rotation.z = a;
      p.card.set('opacity', this.shown);
    });
  }
}
