import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pushDismiss } from '@/ui/dismiss';
import { goBack, overlayKey, useUi } from './ui';

beforeEach(() => {
  useUi.setState({ tab: 'map', overlays: [], toasts: [] });
});

describe('useUi overlays', () => {
  it('stacks and pops', () => {
    const { open, close } = useUi.getState();
    open({ kind: 'conversation', convId: 'c1' });
    open({ kind: 'camera', convId: 'c1' });
    expect(useUi.getState().overlays.map(overlayKey)).toEqual(['conversation:c1', 'camera:c1']);
    close();
    expect(useUi.getState().overlays.map(overlayKey)).toEqual(['conversation:c1']);
    close();
    close();
    expect(useUi.getState().overlays).toEqual([]);
  });

  it('ignores a duplicate of the top overlay but allows a different id', () => {
    const { open } = useUi.getState();
    open({ kind: 'stage', stageId: 'main' });
    open({ kind: 'stage', stageId: 'main' });
    expect(useUi.getState().overlays).toHaveLength(1);
    open({ kind: 'stage', stageId: 'beach' });
    expect(useUi.getState().overlays).toHaveLength(2);
  });
});

describe('goBack', () => {
  it('closes a registered sheet first, then overlays, then returns to the map', () => {
    const closed = vi.fn();
    const off = pushDismiss(closed);
    useUi.getState().open({ kind: 'settings' });
    useUi.getState().setTab('chat');

    expect(goBack()).toBe(true);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(useUi.getState().overlays).toHaveLength(1);
    off();

    expect(goBack()).toBe(true);
    expect(useUi.getState().overlays).toHaveLength(0);

    expect(goBack()).toBe(true);
    expect(useUi.getState().tab).toBe('map');

    expect(goBack()).toBe(false);
  });
});

describe('toasts', () => {
  it('queues, caps at three, drops repeats and expires', () => {
    vi.useFakeTimers();
    const { toast } = useUi.getState();
    toast('a');
    toast('a');
    toast('b', 'ok');
    toast('c', 'warn');
    toast('d', 'error');
    expect(useUi.getState().toasts.map((t) => t.msg)).toEqual(['b', 'c', 'd']);
    vi.advanceTimersByTime(10_000);
    expect(useUi.getState().toasts).toEqual([]);
    vi.useRealTimers();
  });
});
