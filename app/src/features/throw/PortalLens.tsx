import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useLive, watch } from './liveSocket';
import './lens.css';

/** The portal in small: its steel ring and, inside, what its screen shows right now. */
export function PortalLens({ gateId, children, className }: { gateId: string; children?: ReactNode; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useLive((s) => s.live);

  useEffect(
    () =>
      watch(gateId, (picture) => {
        const c = canvas.current;
        const g = c?.getContext('2d', { alpha: false });
        if (!c || !g) return;
        if (c.width !== picture.width) {
          c.width = picture.width;
          c.height = picture.height;
        }
        g.drawImage(picture, 0, 0);
      }),
    [gateId],
  );

  return (
    <div className={`pl-ring${className ? ` ${className}` : ''}`}>
      <div className="pl-glass">
        {/* What stands in for the picture until it comes. */}
        {children}
        <canvas ref={canvas} className={live ? 'is-live' : undefined} aria-hidden="true" />
      </div>
    </div>
  );
}
