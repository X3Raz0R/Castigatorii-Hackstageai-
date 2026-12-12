import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { cx } from '@/ui';
import './portal.css';

export interface PortalRingProps {
  /** Gate colour: the LED strip around the screen. Any CSS colour. */
  color: string;
  /** What the round screen shows; it should fill its parent. */
  children: ReactNode;
  /** `sm` drops the bolts and seams, which turn to noise on a thumbnail. */
  size?: 'lg' | 'sm';
  className?: string;
}

const BOLTS = Array.from({ length: 12 }, (_, i) => {
  const a = ((i + 0.5) / 12) * Math.PI * 2;
  return { x: 100 + Math.cos(a) * 95, y: 100 + Math.sin(a) * 95 };
});

// Joints between the four cast segments of the concrete rim.
const SEAMS = [45, 135, 225, 315].map((deg) => {
  const a = (deg * Math.PI) / 180;
  return { x1: 100 + Math.cos(a) * 90.6, y1: 100 + Math.sin(a) * 90.6, x2: 100 + Math.cos(a) * 99.4, y2: 100 + Math.sin(a) * 99.4 };
});

/**
 * The gate itself: a round concrete rim, a brushed-metal bezel and a circular
 * screen with an LED strip in the gate colour. Fills its (square) parent.
 * Plain SVG strokes and gradients: no filters, so it stays cheap while it is
 * being resized by the swap animation.
 */
export function PortalRing({ color, children, size = 'lg', className }: PortalRingProps) {
  // useId may contain characters that are not safe inside `url(#…)`.
  const id = `pt${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const concrete = `${id}-concrete`;
  const metal = `${id}-metal`;
  return (
    <div className={cx('pt-ring', `pt-ring--${size}`, className)} style={{ '--gate': color } as CSSProperties}>
      <svg className="pt-ring__rim" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
        <defs>
          {/* Lit from above, like everything under festival floodlights. */}
          <linearGradient id={concrete} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor="#5a5a61" />
            <stop offset="0.45" stopColor="#303035" />
            <stop offset="1" stopColor="#18181b" />
          </linearGradient>
          <linearGradient id={metal} x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0" stopColor="#15151a" />
            <stop offset="0.5" stopColor="#7c7c86" />
            <stop offset="0.62" stopColor="#d2d2da" />
            <stop offset="0.74" stopColor="#5c5c66" />
            <stop offset="1" stopColor="#1d1d22" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r="95" fill="none" stroke={`url(#${concrete})`} strokeWidth="10" />
        {/* Aggregate in the concrete: two dash patterns that never line up. */}
        <circle cx="100" cy="100" r="96.5" fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="5" strokeDasharray="0.7 3.3" />
        <circle cx="100" cy="100" r="93" fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="5" strokeDasharray="0.9 4.7" />
        <circle cx="100" cy="100" r="99.5" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="0.8" />
        <circle cx="100" cy="100" r="87.5" fill="none" stroke={`url(#${metal})`} strokeWidth="5" />
        <circle cx="100" cy="100" r="90" fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth="0.8" />
        <g className="pt-ring__detail">
          {SEAMS.map((s, i) => (
            <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="rgba(0,0,0,0.5)" strokeWidth="0.9" />
          ))}
          {BOLTS.map((b, i) => (
            <circle key={i} cx={b.x} cy={b.y} r="1.7" fill="#0d0d10" stroke="rgba(255,255,255,0.2)" strokeWidth="0.5" />
          ))}
        </g>
      </svg>
      <div className="pt-ring__screen">{children}</div>
      <div className="pt-ring__led" aria-hidden="true" />
    </div>
  );
}
