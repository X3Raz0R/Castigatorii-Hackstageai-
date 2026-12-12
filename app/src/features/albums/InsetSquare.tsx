import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Shot } from '@shared/v2';
import { motion, useMotionValue } from 'motion/react';
import { cx, haptic } from '@/ui';
import { TOP_LEFT, placeOf } from './place';
import type { Place } from './place';
import { ShotImage } from './ShotImage';
import './albums.css';

/** A press that travels further was a drag. */
const TAP_PX = 12;

export interface InsetSquareProps {
  at: Place;
  onPlace(at: Place): void;
  /** Not called for the press that ended a drag. */
  onTap(): void;
  label: string;
  className?: string;
  disabled?: boolean;
  children: ReactNode;
}

/** The second camera of a Double. Lies anywhere in the free area of the picture around it (`.fr`) and stays where it is left. */
export function InsetSquare({ at, onPlace, onTap, label, className, disabled, children }: InsetSquareProps) {
  const area = useRef<HTMLDivElement>(null);
  const square = useRef<HTMLButtonElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const pressed = useRef({ x: 0, y: 0 });
  // Given, not measured by motion: it would measure the square where it was last left and take that for zero.
  const [limit, setLimit] = useState({ left: 0, top: 0, right: 0, bottom: 0 });

  const room = () => ({
    w: (area.current?.clientWidth ?? 0) - (square.current?.offsetWidth ?? 0),
    h: (area.current?.clientHeight ?? 0) - (square.current?.offsetHeight ?? 0),
  });

  // Same place in the picture when the picture changes size.
  useLayoutEffect(() => {
    const put = () => {
      const [w, h] = [Math.max(0, room().w), Math.max(0, room().h)];
      x.set(at.x * w);
      y.set(at.y * h);
      setLimit({ left: 0, top: 0, right: w, bottom: h });
    };
    put();
    const ro = new ResizeObserver(put);
    if (area.current) ro.observe(area.current);
    return () => ro.disconnect();
  }, [at.x, at.y]);

  return (
    <div ref={area} className="fr__free">
      <motion.button
        ref={square}
        type="button"
        className={cx('al-inset', className)}
        aria-label={label}
        data-chrome=""
        disabled={disabled}
        style={{ x, y }}
        drag
        dragMomentum={false}
        dragElastic={0}
        dragConstraints={limit}
        whileTap={{ scale: 0.97 }}
        propagate={{ tap: false }}
        onDragEnd={() => {
          haptic('light');
          onPlace(placeOf(x.get(), y.get(), room()));
        }}
        onPointerDownCapture={(e) => {
          pressed.current = { x: e.clientX, y: e.clientY };
        }}
        onClick={(e) => {
          // `detail` 0: a keyboard or a screen reader.
          if (e.detail === 0 || Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) < TAP_PX) onTap();
        }}
      >
        {children}
      </motion.button>
    </div>
  );
}

/** The same square, small and still, over a thumbnail. */
export function MiniInset({ shot, eager }: { shot: Shot; eager?: boolean }) {
  const { x, y } = shot.insetAt ?? TOP_LEFT;
  return (
    <span className="al-mini" style={{ '--x': x, '--y': y } as CSSProperties}>
      <ShotImage shot={shot} part="inset" eager={eager} />
    </span>
  );
}
