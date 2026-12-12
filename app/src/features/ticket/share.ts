/** Clipboard and share helpers that work in the Android WebView, where the modern APIs are patchy. */

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // not focused / not a secure context: fall through to the legacy path
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/** System share sheet when the platform has one; otherwise the text goes to the clipboard. */
export async function shareText(text: string, title = 'Nibi'): Promise<ShareOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
      // anything else: fall back to copying
    }
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}

/** Keeps the screen on (ticket shown at the gate). Returns a release function; a no-op where unsupported. */
export async function keepAwake(): Promise<() => void> {
  try {
    const lock = await navigator.wakeLock?.request('screen');
    return () => {
      void lock?.release().catch(() => {});
    };
  } catch {
    return () => {};
  }
}
