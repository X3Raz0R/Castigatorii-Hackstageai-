import '@fontsource-variable/inter/wght.css';
import { createContext } from 'react';
import { continueRender, delayRender, Easing, interpolate, spring } from 'remotion';

/** docs/BRIEF-V2.md §3. Pink = "you can act here" or "this is selected", nothing else. */
export const C = {
  bg: '#0E0B0C',
  surface: '#1B1618',
  raised: '#2A2225',
  text: '#F7F0F2',
  text2: '#B3A6AA',
  pink: '#FFA0D1',
  onPink: '#2B0A1B',
  hairline: 'rgba(247,240,242,0.14)',
} as const;

export const FONT = "'Inter Variable', Inter, system-ui, sans-serif";
export const FPS = 30;
export const s = (seconds: number): number => Math.round(seconds * FPS);

const handle = delayRender('font');
Promise.all([400, 600, 700].map((w) => document.fonts.load(`${w} 40px "Inter Variable"`, 'aăâîșțA'))).then(() =>
  continueRender(handle),
);

export const ease = Easing.bezier(0.22, 1, 0.36, 1);
export const inOut = Easing.bezier(0.65, 0, 0.35, 1);

/** 0→1 between two times in seconds, clamped. */
export const seg = (frame: number, from: number, to: number, easing: (t: number) => number = ease): number =>
  interpolate(frame, [from * FPS, to * FPS], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });

/** The brief's spring, starting at `at` seconds. */
export const pop = (frame: number, at: number, damping = 32, stiffness = 380): number =>
  spring({ frame: frame - at * FPS, fps: FPS, config: { damping, stiffness, mass: 1 } });

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** False when rendering text-free pictures for the deck. */
export const ShowText = createContext(true);

/** Deterministic 0..1 noise. */
export const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
