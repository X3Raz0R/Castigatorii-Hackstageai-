import { useCallback, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LocateOff, MapPinOff, Navigation, X } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { isNative } from '@/lib/platform';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { Button, IconButton, spring } from '@/ui';
import { useLocationStatus } from './status';
import { strings } from './strings';
import { startTracker } from './tracker';
import type { Tracker } from './tracker';
import './location.css';

type PromptKind = 'prompt' | 'denied' | 'deniedWeb' | 'disabled';

function promptKind(permission: ReturnType<typeof useLocationStatus.getState>['permission']): PromptKind | null {
  switch (permission) {
    case 'prompt':
      return 'prompt';
    case 'denied':
      return isNative ? 'denied' : 'deniedWeb';
    case 'disabled':
      return 'disabled';
    default:
      // granted, still checking, or a device without geolocation: nothing to ask.
      return null;
  }
}

/**
 * Always mounted while signed in. Runs the location engine (see tracker.ts) and
 * renders nothing, except a small card on the map when location needs the user:
 * permission not given yet, refused, or the phone's Location switch is off.
 */
export function LocationHost() {
  const t = useStrings(strings);
  const userId = useSession((s) => s.me?.id ?? null);
  const permission = useLocationStatus((s) => s.permission);
  const busy = useLocationStatus((s) => s.busy);
  const dismissed = useLocationStatus((s) => s.dismissed);
  const onMap = useUi((s) => s.tab === 'map');
  const tracker = useRef<Tracker | null>(null);

  useEffect(() => {
    if (!userId) return;
    const instance = startTracker(userId);
    tracker.current = instance;
    return () => {
      instance.stop();
      if (tracker.current === instance) tracker.current = null;
    };
  }, [userId]);

  const act = useCallback(async () => {
    const instance = tracker.current;
    if (!instance) return;
    const before = useLocationStatus.getState().permission;
    const opened = await instance.request();
    const ui = useUi.getState();
    if (!opened) ui.toast(t.settingsFailed, 'error');
    // A browser that has blocked the site answers instantly and silently; say so.
    else if (before === 'denied' && !isNative && useLocationStatus.getState().permission === 'denied') {
      ui.toast(t.stillOff, 'warn');
    }
  }, [t]);

  const kind = promptKind(permission);
  const visible = kind !== null && onMap && !dismissed;
  const copy = kind ? t[kind] : null;
  const Icon = kind === 'prompt' ? Navigation : kind === 'disabled' ? LocateOff : MapPinOff;

  return (
    <AnimatePresence>
      {visible && copy ? (
        <motion.section
          key="location-prompt"
          className="nb-locprompt glass r-20"
          role="status"
          aria-label={t.promptAria}
          initial={{ opacity: 0, y: -16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.97 }}
          transition={spring}
        >
          <span className={`nb-locprompt__icon${kind === 'prompt' ? ' is-ask' : ''}`} aria-hidden="true">
            <Icon size={18} strokeWidth={2.2} />
          </span>
          <div className="nb-locprompt__text">
            <p className="nb-locprompt__title">{copy.title}</p>
            <p className="nb-locprompt__body">{copy.body}</p>
            <Button className="nb-locprompt__action" size="sm" busy={busy} onClick={() => void act()}>
              {copy.action}
            </Button>
          </div>
          <IconButton
            className="nb-locprompt__close"
            label={t.dismiss}
            variant="plain"
            size={32}
            onClick={() => useLocationStatus.setState({ dismissed: true })}
          >
            <X size={18} strokeWidth={2.2} />
          </IconButton>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
