import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion, useIsPresent } from 'motion/react';
import { cx, reducedTween } from '@/ui';
import { pushDismiss } from '@/ui/dismiss';
import './albums.css';

/** A photo's own full screen: fades in place instead of sliding, because the photo does not move. */
export function FullBleed({ children, onBack, label, className }: { children: ReactNode; onBack(): void; label: string; className?: string }) {
  const present = useIsPresent();
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef(onBack);
  back.current = onBack;

  useEffect(() => {
    if (present) return pushDismiss(() => back.current());
  }, [present]);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);

  return createPortal(
    <motion.div
      ref={ref}
      className={cx('al-full', className)}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      // Fading out: a second tap must not close what is underneath.
      style={{ pointerEvents: present ? undefined : 'none' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={reducedTween}
    >
      {children}
    </motion.div>,
    document.body,
  );
}
