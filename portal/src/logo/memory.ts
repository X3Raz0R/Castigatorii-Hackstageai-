/** Which photo stands in which place. Kept on this laptop, so a reload finds everyone where they were. */

interface Spot {
  id: string;
  at: number;
  /** Counts up: the lowest is the oldest. */
  n: number;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'nibi.logo.places';
const KEEP_GONE = 400;

export class Memory {
  private spots: Spot[] = [];
  /** Photos that already had their turn. */
  private gone: string[] = [];
  private n = 0;
  private readonly size: number;
  private readonly store: Store | null;

  constructor(size: number, store: Store | null) {
    this.size = size;
    this.store = store;
    try {
      const was = JSON.parse(store?.getItem(KEY) ?? 'null') as { spots: Spot[]; gone: string[] } | null;
      this.spots = (was?.spots ?? []).filter((s) => s.at < size);
      this.gone = was?.gone ?? [];
      this.n = Math.max(0, ...this.spots.map((s) => s.n));
    } catch {
      // Nothing worth keeping.
    }
  }

  private save(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify({ spots: this.spots, gone: this.gone.slice(-KEEP_GONE) }));
    } catch {
      // Storage full or forbidden: the places still hold until the next reload.
    }
  }

  placeOf(id: string): number | null {
    return this.spots.find((s) => s.id === id)?.at ?? null;
  }

  /** The place it has, the first free one, or the oldest photo's. */
  take(id: string): number {
    const had = this.spots.find((s) => s.id === id);
    if (had) {
      // Thrown again: the newest, not the next to go.
      had.n = ++this.n;
      this.save();
      return had.at;
    }
    let at = 0;
    while (at < this.size && this.spots.some((s) => s.at === at)) at++;
    if (at === this.size) {
      const oldest = this.spots.reduce((a, b) => (b.n < a.n ? b : a));
      at = oldest.at;
      this.gone.push(oldest.id);
      this.spots = this.spots.filter((s) => s !== oldest);
    }
    this.gone = this.gone.filter((g) => g !== id);
    this.spots.push({ id, at, n: ++this.n });
    this.save();
    return at;
  }

  free(id: string): void {
    this.spots = this.spots.filter((s) => s.id !== id);
    this.save();
  }

  /** The wall as the relay has it, newest first. Says who stands where. */
  restore(newestFirst: string[]): Map<string, number> {
    const age = new Map(newestFirst.map((id, i) => [id, i]));
    this.spots = this.spots.filter((s) => age.has(s.id));
    const fresh = newestFirst.filter((id) => this.placeOf(id) === null && !this.gone.includes(id));
    // More than there are places: only the newest get one.
    this.gone.push(...fresh.splice(this.size));
    const oldestHere = Math.max(-1, ...this.spots.map((s) => age.get(s.id)!));
    for (const id of fresh.reverse()) {
      // No room, and older than everyone who stands: it had its turn.
      if (this.spots.length >= this.size && age.get(id)! > oldestHere) this.gone.push(id);
      else this.take(id);
    }
    this.save();
    return new Map(this.spots.map((s) => [s.id, s.at]));
  }
}
