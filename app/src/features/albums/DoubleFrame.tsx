import { useEffect, useRef, useState } from 'react';
import type { Shot } from '@shared/v2';
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { cx, haptic, reducedTween, spring, useViewportHeight, useViewportWidth } from '@/ui';
import { ShotImage } from './ShotImage';
import { cornerPoint, snapCorner } from './snap';
import type { Box, Corner } from './snap';

const SIZE = 130;
const MARGIN = 21;

export interface DoubleFrameProps {
  shot: Shot;
  /** False for neighbours in a pager: videos wait. */
  active?: boolean;
  /** Pixels the controls cover, so the inset never hides under them. */
  top: number;
  bottom: number;
}

/** A shot over the whole screen. A Double gets its round second view: drag to a corner, tap to swap. */
export function DoubleFrame({ shot, active = true, top, bottom }: DoubleFrameProps) {
  const [swapped, setSwapped] = useState(false);
  return (
    <div className="al-frame">
      <ShotImage shot={shot} eager playing={active} sound className={cx('al-frame__main', shot.w > shot.h && 'is-wide')} />
      {shot.double ? (
        <>
          <ShotImage shot={shot} part="inset" eager className={cx('al-frame__main', 'al-frame__other', swapped && 'is-front')} />
          <RoundInset
            top={top}
            bottom={bottom}
            onTap={() => {
              haptic('selection');
              setSwapped((s) => !s);
            }}
          >
            <ShotImage shot={shot} part="inset" eager />
            <ShotImage shot={shot} part="main" eager className={cx('al-inset__swap', swapped && 'is-front')} />
          </RoundInset>
        </>
      ) : null}
    </div>
  );
}

function RoundInset({ children, top, bottom, onTap }: { children: React.ReactNode; top: number; bottom: number; onTap(): void }) {
  const w = useViewportWidth();
  const h = useViewportHeight();
  const reduced = useReducedMotion();
  const box: Box = { minX: MARGIN, maxX: w - SIZE - MARGIN, minY: top, maxY: Math.max(top, h - bottom - SIZE) };
  const [corner, setCorner] = useState<Corner>('tl');
  const rest = cornerPoint(corner, box);
  const x = useMotionValue(rest.x);
  const y = useMotionValue(rest.y);
  const dragging = useRef(false);

  // Follows rotation and bars that appear; a release settles itself below.
  useEffect(() => {
    if (dragging.current) return;
    const a = animate(x, rest.x, reduced ? reducedTween : spring);
    const b = animate(y, rest.y, reduced ? reducedTween : spring);
    return () => {
      a.stop();
      b.stop();
    };
  }, [rest.x, rest.y]);

  return (
    <motion.button
      type="button"
      className="al-inset"
      aria-label="Schimbă între cele două camere"
      style={{ x, y, width: SIZE, height: SIZE }}
      drag
      dragMomentum={false}
      whileTap={{ scale: 0.97 }}
      propagate={{ tap: false }}
      onTap={onTap}
      onDragStart={() => {
        dragging.current = true;
      }}
      onDragEnd={(_, info) => {
        dragging.current = false;
        const next = snapCorner(x.get(), y.get(), info.velocity.x, info.velocity.y, box);
        const p = cornerPoint(next, box);
        haptic('light');
        setCorner(next);
        animate(x, p.x, reduced ? reducedTween : { ...spring, velocity: info.velocity.x });
        animate(y, p.y, reduced ? reducedTween : { ...spring, velocity: info.velocity.y });
      }}
    >
      {children}
    </motion.button>
  );
}
