import { AnimatePresence, motion } from 'motion/react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { useUi } from '@/state/ui';
import type { ToastTone } from '@/state/ui';
import { cx } from './cx';
import { spring } from './motion';

const ICONS: Record<ToastTone, typeof Info> = {
  info: Info,
  ok: CircleCheck,
  warn: TriangleAlert,
  error: CircleAlert,
};

/** Renders `useUi().toasts`. Mounted once by the shell; features call `useUi.getState().toast(msg, tone)`. */
export function ToastHost() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismissToast);
  return (
    <div className="nb-toasts" aria-live="polite" aria-atomic="false">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon = ICONS[t.tone];
          return (
            <motion.button
              key={t.id}
              type="button"
              layout="position"
              className={cx('nb-toast glass', `nb-toast--${t.tone}`)}
              role={t.tone === 'error' ? 'alert' : 'status'}
              initial={{ opacity: 0, y: -24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96, transition: { duration: 0.16 } }}
              transition={spring}
              onClick={() => dismiss(t.id)}
            >
              <Icon className="nb-toast__icon" size={18} strokeWidth={2.4} aria-hidden="true" />
              <span className="nb-toast__msg t-footnote">{t.msg}</span>
            </motion.button>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
