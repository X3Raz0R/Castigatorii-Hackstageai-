/** Connects the phone's motion sensor to the flick detector. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createFlickDetector, createGravitySplitter } from './gesture';

type Permission = 'granted' | 'ask' | 'denied';

interface AskableMotion {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const askable = (): AskableMotion | null =>
  typeof DeviceMotionEvent === 'undefined' ? null : (DeviceMotionEvent as unknown as AskableMotion);

const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * iOS needs a tap before it lets a page feel motion; Chrome has the same call but
 * usually says yes on its own. So try quietly first and show a button only when refused.
 */
export function useMotionPermission(): { state: Permission; ask(): Promise<void> } {
  const [state, setState] = useState<Permission>('granted');
  useEffect(() => {
    askable()
      ?.requestPermission?.()
      .then((a) => setState(a === 'granted' ? 'granted' : 'denied'))
      .catch(() => setState('ask'));
  }, []);
  const ask = useCallback(async () => {
    const answer = await askable()
      ?.requestPermission?.()
      .catch(() => 'denied' as const);
    setState(answer === 'granted' ? 'granted' : 'denied');
  }, []);
  return { state, ask };
}

export function useFlick(active: boolean, onFlick: (speed: number) => void): void {
  const handler = useRef(onFlick);
  handler.current = onFlick;
  useEffect(() => {
    if (!active) return;
    const detect = createFlickDetector();
    const split = createGravitySplitter(isIos ? -1 : 1);
    const onMotion = (e: DeviceMotionEvent): void => {
      const g = e.accelerationIncludingGravity;
      const a = e.acceleration;
      if (!g || g.x === null || g.y === null || g.z === null) return;
      const linear = a && a.x !== null && a.y !== null && a.z !== null ? { x: a.x, y: a.y, z: a.z } : null;
      const speed = detect(split(e.timeStamp, { x: g.x, y: g.y, z: g.z }, linear));
      if (speed !== null) handler.current(speed);
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [active]);
}
