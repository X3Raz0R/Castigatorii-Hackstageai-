/**
 * Bytes that do not pass through the backend's own counters (LiveKit media,
 * images and voice notes loaded by the WebView, map tiles) are reported here.
 * The cloud backend plugs its meter in; with the mock backend it is a no-op.
 */
type Sink = (up: number, down: number) => void;

let sink: Sink | null = null;

export function setUsageSink(next: Sink | null): void {
  sink = next;
}

export function reportUsage(up: number, down: number): void {
  if (up > 0 || down > 0) sink?.(Math.max(0, up), Math.max(0, down));
}

/** Turns cumulative counters (per stats id) into deltas; ids that vanish are forgotten. */
export function createDeltaCounter(): (totals: Map<string, number>) => number {
  let last = new Map<string, number>();
  return (totals) => {
    let delta = 0;
    for (const [id, value] of totals) {
      const before = last.get(id);
      // A new id counts from zero; a counter that went backwards was reset (new transport).
      delta += before === undefined || value < before ? value : value - before;
    }
    last = totals;
    return delta;
  };
}
