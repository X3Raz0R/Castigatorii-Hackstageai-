/**
 * LIFO stack of "close me" handlers. Sheets and Screens register here while
 * mounted so one Escape press / Android back press closes exactly the top one,
 * including sheets a feature mounts locally (outside the overlay stack).
 */
type Handler = () => void;

const stack: Handler[] = [];

export function pushDismiss(handler: Handler): () => void {
  stack.push(handler);
  return () => {
    const i = stack.lastIndexOf(handler);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Runs the top handler. Returns false when nothing was registered. */
export function dismissTop(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top();
  return true;
}

export function dismissDepth(): number {
  return stack.length;
}
