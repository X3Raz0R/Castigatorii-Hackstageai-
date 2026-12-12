import { describe, expect, it } from 'vitest';
import { dismissDepth, dismissTop, pushDismiss } from './dismiss';

describe('dismiss stack', () => {
  it('runs only the most recent handler', () => {
    const calls: string[] = [];
    const offA = pushDismiss(() => calls.push('a'));
    const offB = pushDismiss(() => calls.push('b'));
    expect(dismissTop()).toBe(true);
    expect(calls).toEqual(['b']);
    offB();
    expect(dismissTop()).toBe(true);
    expect(calls).toEqual(['b', 'a']);
    offA();
    expect(dismissDepth()).toBe(0);
    expect(dismissTop()).toBe(false);
  });

  it('unregisters out of order without disturbing the rest', () => {
    const calls: string[] = [];
    const offA = pushDismiss(() => calls.push('a'));
    const offB = pushDismiss(() => calls.push('b'));
    offA();
    dismissTop();
    expect(calls).toEqual(['b']);
    offB();
  });
});
