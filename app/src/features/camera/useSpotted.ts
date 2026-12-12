import { useCallback, useEffect, useRef, useState } from 'react';
import { gateById } from '@/data';
import { parseLink } from '@/lib/deepLinks';
import { readVideo } from '@/lib/qr';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { haptic } from '@/ui';
import { createWatch } from './spotted';

/** Pause after each look: at most four a second. */
const PAUSE_MS = 250;

/** Only what a button can be offered for; every other QR code in the world is left alone. */
function ours(text: string | null): string | null {
  const link = text ? parseLink(text) : null;
  if (!link) return null;
  if (link.kind === 'portal') return gateById(link.gateId) ? text : null;
  // My own code in a mirror, or a friend I already have: nothing to offer.
  if (link.kind === 'friend') return link.id === useGuest.getState().me.id || useCrew.getState().people[link.id] ? null : text;
  if (!/^[A-Z0-9]{4,10}$/.test(link.code)) return null;
  return useCrew.getState().groups.some((g) => g.code === link.code && !g.sample) ? null : text;
}

/** The Nibi code in the live picture, while `on`. */
export function useSpotted(videoRef: React.RefObject<HTMLVideoElement | null>, on: boolean): { code: string | null; dismiss(): void } {
  const [code, setCode] = useState<string | null>(null);
  const [watch] = useState(createWatch);
  const last = useRef<string | null>(null);

  const show = useCallback((next: string | null) => {
    if (next === last.current) return;
    last.current = next;
    setCode(next);
    if (next) haptic('medium');
  }, []);

  useEffect(() => {
    if (!on) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    watch.resume(Date.now());
    const tick = async (): Promise<void> => {
      const text = videoRef.current ? await readVideo(videoRef.current) : null;
      if (!live) return;
      show(watch.see(ours(text), Date.now()));
      timer = setTimeout(() => void tick(), PAUSE_MS);
    };
    timer = setTimeout(() => void tick(), PAUSE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      show(null);
    };
  }, [on, videoRef, watch, show]);

  const dismiss = useCallback(() => {
    watch.dismiss(Date.now());
    show(null);
  }, [watch, show]);

  return { code, dismiss };
}
