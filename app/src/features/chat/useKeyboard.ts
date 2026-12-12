import { useEffect, useState } from 'react';

export interface KeyboardState {
  /**
   * Pixels at the bottom of the layout viewport covered by the on-screen
   * keyboard. 0 when the WebView resizes itself (Android `adjustResize`), in
   * which case the layout already ends above the keyboard.
   */
  inset: number;
  /** The keyboard is up, whichever way the WebView handles it. */
  open: boolean;
}

/** Below this, a height change is browser chrome or a rounding wobble, not a keyboard. */
const MIN_KEYBOARD_PX = 100;

let tallest = 0;
let widthAtTallest = 0;

function read(): KeyboardState {
  if (typeof window === 'undefined') return { inset: 0, open: false };
  const layoutH = window.innerHeight;
  // Rotation changes what "full height" means.
  if (window.innerWidth !== widthAtTallest) {
    widthAtTallest = window.innerWidth;
    tallest = layoutH;
  } else if (layoutH > tallest) tallest = layoutH;

  const vv = window.visualViewport;
  // Edge-to-edge WebViews keep the layout viewport and shrink only the visual one.
  const covered = vv ? Math.round(layoutH - vv.height - vv.offsetTop) : 0;
  const inset = covered >= MIN_KEYBOARD_PX ? covered : 0;
  const resized = tallest - layoutH >= MIN_KEYBOARD_PX;
  return { inset, open: inset > 0 || resized };
}

/**
 * Tracks the on-screen keyboard through `visualViewport`, so a composer can sit
 * exactly on top of it in both WebView modes (resize and overlay).
 */
export function useKeyboard(): KeyboardState {
  const [state, setState] = useState<KeyboardState>(read);

  useEffect(() => {
    const update = (): void => {
      const next = read();
      setState((prev) => (prev.inset === next.inset && prev.open === next.open ? prev : next));
    };
    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    update();
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return state;
}
