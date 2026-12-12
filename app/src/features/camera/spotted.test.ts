import { describe, expect, it } from 'vitest';
import { HOLD_MS, LINGER_MS, REARM_MS, createWatch } from './spotted';

describe('a code in the live picture', () => {
  it('stays on screen while the phone is lowered, then goes', () => {
    const w = createWatch();
    expect(w.see('golf', 0)).toBe('golf');
    expect(w.see(null, LINGER_MS)).toBe('golf');
    expect(w.see(null, LINGER_MS + 1)).toBeNull();
    expect(w.see('golf', LINGER_MS + 250)).toBe('golf');
  });

  it('does not come back after dismissal until it left the view', () => {
    const w = createWatch();
    w.see('golf', 0);
    w.dismiss(100);
    let now = 250;
    for (; now < 60_000; now += 250) expect(w.see('golf', now)).toBeNull();
    expect(w.see(null, now + REARM_MS - 1000)).toBeNull();
    expect(w.see('golf', now + REARM_MS - 900)).toBeNull();
    expect(w.see('golf', now + 2 * REARM_MS)).toBe('golf');
  });

  it('keeps it dismissed across a visit to another screen', () => {
    const w = createWatch();
    w.see('golf', 0);
    w.dismiss(100);
    w.resume(300_000);
    expect(w.see('golf', 300_250)).toBeNull();
    expect(w.see('tokyo', 300_500)).toBe('tokyo');
  });

  it('does not flicker between two codes, but follows the phone to the next one', () => {
    const w = createWatch();
    w.see('golf', 0);
    expect(w.see('tokyo', 250)).toBe('golf');
    expect(w.see('golf', 500)).toBe('golf');
    expect(w.see('tokyo', 500 + HOLD_MS + 1)).toBe('tokyo');
  });
});
