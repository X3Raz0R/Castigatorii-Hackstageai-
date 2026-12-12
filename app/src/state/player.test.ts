import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SNIPPET_SECONDS } from '@/data/lineup';
import { attachAudio, usePlayer } from './player';

// No <audio> element is attached here, so the store runs on its silent clock —
// the same path the app takes when no audio output is available.
describe('usePlayer (clock fallback)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    attachAudio(null);
    usePlayer.getState().stop();
  });

  afterEach(() => {
    usePlayer.getState().stop();
    vi.useRealTimers();
  });

  it('starts idle', () => {
    const s = usePlayer.getState();
    expect([s.stageId, s.artistId, s.progress, s.source]).toEqual([null, null, 0, null]);
  });

  it('plays one snippet and reports progress from 0 to 1', () => {
    usePlayer.getState().play('main', 'yeat');
    expect(usePlayer.getState()).toMatchObject({ stageId: 'main', artistId: 'yeat', progress: 0, source: 'clock' });
    vi.advanceTimersByTime((SNIPPET_SECONDS * 1000) / 2);
    const half = usePlayer.getState().progress;
    expect(half).toBeGreaterThan(0.45);
    expect(half).toBeLessThan(0.55);
  });

  it('ends by itself after the snippet', () => {
    usePlayer.getState().play('main', 'yeat');
    vi.advanceTimersByTime(SNIPPET_SECONDS * 1000 + 300);
    expect(usePlayer.getState()).toMatchObject({ stageId: null, artistId: null, progress: 0, source: null });
  });

  it('stop() goes back to idle at once', () => {
    usePlayer.getState().play('main', 'yeat');
    vi.advanceTimersByTime(3000);
    usePlayer.getState().stop();
    expect(usePlayer.getState()).toMatchObject({ stageId: null, artistId: null, progress: 0 });
    vi.advanceTimersByTime(SNIPPET_SECONDS * 1000);
    expect(usePlayer.getState().stageId).toBeNull();
  });

  it('only ever plays one snippet: a second play replaces the first and restarts the clock', () => {
    usePlayer.getState().play('main', 'yeat');
    vi.advanceTimersByTime(10_000);
    usePlayer.getState().play('essence', 'nane');
    expect(usePlayer.getState()).toMatchObject({ stageId: 'essence', artistId: 'nane', progress: 0 });
    // The first snippet's end time passes; the second must still be running.
    vi.advanceTimersByTime(6000);
    expect(usePlayer.getState().stageId).toBe('essence');
    expect(usePlayer.getState().progress).toBeGreaterThan(0.35);
    vi.advanceTimersByTime(SNIPPET_SECONDS * 1000);
    expect(usePlayer.getState().stageId).toBeNull();
  });

  it('setProgress clamps and is ignored while idle', () => {
    usePlayer.getState().setProgress(0.5);
    expect(usePlayer.getState().progress).toBe(0);
    usePlayer.getState().play('main', 'yeat');
    usePlayer.getState().setProgress(7);
    expect(usePlayer.getState().progress).toBe(1);
    usePlayer.getState().setProgress(-1);
    expect(usePlayer.getState().progress).toBe(0);
  });
});

describe('usePlayer with an audio element', () => {
  interface FakeAudio {
    src: string;
    volume: number;
    currentTime: number;
    duration: number;
    paused: boolean;
    ended: boolean;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
  }

  function fakeAudio(playResult: () => Promise<void>): FakeAudio {
    const el: FakeAudio = {
      src: '',
      volume: 1,
      currentTime: 0,
      duration: Number.NaN,
      paused: true,
      ended: false,
      play: vi.fn(() => {
        el.paused = false;
        return playResult();
      }),
      pause: vi.fn(() => {
        el.paused = true;
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    return el;
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    usePlayer.getState().stop();
    attachAudio(null);
    vi.useRealTimers();
  });

  it('loads the bundled file, fades in, follows the element and fades out on stop', async () => {
    const el = fakeAudio(() => Promise.resolve());
    attachAudio(el as unknown as HTMLAudioElement);

    usePlayer.getState().play('main', 'yeat');
    expect(el.src).toMatch(/snippets\/yeat\.ogg$/);
    expect(el.play).toHaveBeenCalledTimes(1);
    expect(el.volume).toBe(0);
    expect(usePlayer.getState().source).toBe('file');

    await vi.advanceTimersByTimeAsync(500);
    expect(el.volume).toBe(1);

    el.currentTime = 7.5;
    await vi.advanceTimersByTimeAsync(150);
    expect(usePlayer.getState().progress).toBeCloseTo(0.5, 2);

    usePlayer.getState().stop();
    expect(usePlayer.getState().stageId).toBeNull();
    expect(el.paused).toBe(false); // still fading
    await vi.advanceTimersByTimeAsync(400);
    expect(el.volume).toBe(0);
    expect(el.paused).toBe(true);
  });

  it('ends when the element reaches the snippet length', async () => {
    const el = fakeAudio(() => Promise.resolve());
    attachAudio(el as unknown as HTMLAudioElement);
    usePlayer.getState().play('main', 'yeat');
    el.currentTime = SNIPPET_SECONDS;
    await vi.advanceTimersByTimeAsync(150);
    expect(usePlayer.getState().stageId).toBeNull();
    expect(el.paused).toBe(true);
  });

  it('a fade-out in flight never silences the next snippet', async () => {
    const el = fakeAudio(() => Promise.resolve());
    attachAudio(el as unknown as HTMLAudioElement);
    usePlayer.getState().play('main', 'yeat');
    await vi.advanceTimersByTimeAsync(500);
    usePlayer.getState().stop();
    usePlayer.getState().play('essence', 'nane');
    await vi.advanceTimersByTimeAsync(600);
    expect(el.src).toMatch(/snippets\/nane\.ogg$/);
    expect(el.paused).toBe(false);
    expect(el.volume).toBe(1);
    expect(usePlayer.getState().stageId).toBe('essence');
  });

  it('keeps the moment alive on a silent clock when the file cannot play', async () => {
    const el = fakeAudio(() => Promise.reject(new Error('NotSupportedError')));
    attachAudio(el as unknown as HTMLAudioElement);
    usePlayer.getState().play('main', 'yeat');
    await vi.advanceTimersByTimeAsync(50);
    // No Web Audio in this environment, so the stand-in is the clock.
    expect(usePlayer.getState()).toMatchObject({ stageId: 'main', source: 'clock' });
    expect(el.paused).toBe(true);
    await vi.advanceTimersByTimeAsync(SNIPPET_SECONDS * 1000 + 300);
    expect(usePlayer.getState().stageId).toBeNull();
  });
});
