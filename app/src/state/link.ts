import { create } from 'zustand';
import type { DataUsage, LinkStatus, Unsub } from '@shared/contracts';
import { backend, mockBackend } from '@/lib/backend';

export interface LinkState {
  /** What the UI and the outbox adapt to: the debug override if set, else the real link. */
  status: LinkStatus;
  usage: DataUsage;
  /** The backend's own reading, ignoring the override. */
  actual: LinkStatus;
  /** Demo switch (settings, or `window.__nibi.setLink('weak')`); null follows the real link. */
  override: LinkStatus | null;
  setOverride(status: LinkStatus | null): void;
}

function initialStatus(): LinkStatus {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
}

export const useLink = create<LinkState>()((set, get) => ({
  status: initialStatus(),
  usage: backend.usage(),
  actual: initialStatus(),
  override: null,
  setOverride(override) {
    // The mock backend really drops the link, so sends fail the way they would on a phone.
    mockBackend?.setLink(override);
    set({ override, status: override ?? get().actual });
  },
}));

const USAGE_POLL_MS = 1500;

/** Keeps the store in step with the backend. Called once from boot. */
export function wireLink(): Unsub {
  const off = backend.onStatus((actual) => {
    useLink.setState((s) => ({ actual, status: s.override ?? actual }));
  });
  const refreshUsage = (): void => {
    const next = backend.usage();
    const prev = useLink.getState().usage;
    if (next.bytesUp !== prev.bytesUp || next.bytesDown !== prev.bytesDown || next.since !== prev.since) {
      useLink.setState({ usage: next });
    }
  };
  refreshUsage();
  // The Backend contract has no usage event; the counter is cheap to poll.
  const timer = setInterval(refreshUsage, USAGE_POLL_MS);
  return () => {
    off();
    clearInterval(timer);
  };
}
