/** Who is here, which groups exist, every shot and each gate's wall. One JSON file. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Group, Guest, GuestLocation, PortalAnchor, Shot } from '../../shared/v2.ts';
import { asAnchor, asGroup, asGuest, asShot, isId } from './validate.ts';

const MAX_SHOTS = 3000;
const MAX_WALL = 500;

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export class Store {
  guests = new Map<string, Guest>();
  groups = new Map<string, Group>();
  /** Shared with a target: shows in albums. */
  shots = new Map<string, Shot>();
  /** Offered to a portal: looked up by `portal.throw`, never shown in an album. */
  armed = new Map<string, Shot>();
  locations = new Map<string, GuestLocation>();
  /** Gate id → shot ids, oldest first. */
  walls = new Map<string, string[]>();
  /** Guest id → the secret of the phone that owns it. Never sent to anyone. */
  keys = new Map<string, string>();
  /** Gate id → where it really stands. */
  anchors = new Map<string, PortalAnchor>();
  /** Guest id → their friends. Always both ways. */
  friends = new Map<string, Set<string>>();

  private readonly file: string;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'state.json');
    this.load();
  }

  findShot(id: string): Shot | undefined {
    return this.armed.get(id) ?? this.shots.get(id);
  }

  wall(gateId: string): Shot[] {
    return (this.walls.get(gateId) ?? []).flatMap((id) => this.findShot(id) ?? []);
  }

  putOnWall(gateId: string, shotId: string): void {
    const rest = (this.walls.get(gateId) ?? []).filter((id) => id !== shotId);
    this.walls.set(gateId, [...rest, shotId].slice(-MAX_WALL));
    this.save();
  }

  takeOffWall(gateId: string, shotId: string): void {
    this.walls.set(gateId, (this.walls.get(gateId) ?? []).filter((id) => id !== shotId));
    this.save();
  }

  /** Makes two guests friends, both ways. False when they already were. */
  befriend(a: string, b: string): boolean {
    if (this.friends.get(a)?.has(b)) return false;
    for (const [x, y] of [[a, b], [b, a]]) {
      const set = this.friends.get(x) ?? new Set<string>();
      set.add(y);
      this.friends.set(x, set);
    }
    return true;
  }

  /** Everyone this guest knows: co-members of any group, and friends. */
  coMembers(guestId: string): Set<string> {
    const out = new Set<string>(this.friends.get(guestId));
    for (const g of this.groups.values()) if (g.memberIds.includes(guestId)) g.memberIds.forEach((id) => out.add(id));
    out.delete(guestId);
    return out;
  }

  /** Author, group members or the one person. Nobody else, ever. */
  audience(shot: Shot): Set<string> {
    const out = new Set([shot.authorId]);
    if (shot.target.kind === 'person') out.add(shot.target.id);
    if (shot.target.kind === 'group') this.groups.get(shot.target.id)?.memberIds.forEach((id) => out.add(id));
    return out;
  }

  save(): void {
    this.timer ??= setTimeout(() => this.flush(), 400);
  }

  flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const onWall = new Set([...this.walls.values()].flat());
    const data = {
      guests: [...this.guests.values()],
      groups: [...this.groups.values()],
      shots: [...this.shots.values()].filter((s, i, all) => onWall.has(s.id) || i >= all.length - MAX_SHOTS),
      armed: [...this.armed.values()].filter((s, i, all) => onWall.has(s.id) || i >= all.length - 100),
      locations: [...this.locations.values()],
      walls: Object.fromEntries(this.walls),
      anchors: [...this.anchors.values()],
      keys: Object.fromEntries(this.keys),
      // Each pair once.
      friends: [...this.friends].flatMap(([a, set]) => [...set].filter((b) => a < b).map((b) => [a, b])),
    };
    try {
      writeFileSync(`${this.file}.tmp`, JSON.stringify(data));
      renameSync(`${this.file}.tmp`, this.file);
    } catch (err) {
      console.error('[relay] state not saved', err);
    }
  }

  private load(): void {
    if (!existsSync(this.file)) return;
    try {
      const d = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, unknown>;
      for (const v of list(d.guests)) {
        const g = asGuest(v);
        if (g) this.guests.set(g.id, g);
      }
      for (const v of list(d.groups)) {
        const g = asGroup(v);
        if (g) this.groups.set(g.id, g);
      }
      for (const key of ['shots', 'armed'] as const) {
        for (const v of list(d[key])) {
          const s = asShot(v);
          if (s) this[key].set(s.id, s);
        }
      }
      for (const v of list(d.locations)) {
        const l = v as GuestLocation;
        if (isId(l?.guestId) && Number.isFinite(l.lng) && Number.isFinite(l.lat)) this.locations.set(l.guestId, l);
      }
      for (const [id, key] of Object.entries((d.keys ?? {}) as Record<string, unknown>)) {
        if (isId(id) && isId(key)) this.keys.set(id, key);
      }
      for (const v of list(d.friends)) {
        const [a, b] = list(v);
        if (isId(a) && isId(b) && a !== b) this.befriend(a, b);
      }
      for (const v of list(d.anchors)) {
        const a = asAnchor(v);
        if (a) this.anchors.set(a.gateId, a);
      }
      for (const [gate, ids] of Object.entries((d.walls ?? {}) as Record<string, unknown>)) {
        if (isId(gate)) this.walls.set(gate, list(ids).filter(isId));
      }
    } catch (err) {
      console.error('[relay] state.json is unreadable, kept as state.bad.json; starting empty', err);
      try {
        renameSync(this.file, this.file.replace(/json$/, 'bad.json'));
      } catch {
        // nothing more to save
      }
    }
  }
}
