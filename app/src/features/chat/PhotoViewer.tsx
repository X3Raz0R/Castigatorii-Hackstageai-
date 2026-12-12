import { useState } from 'react';
import { Download } from 'lucide-react';
import type { Message } from '@shared/contracts';
import { useLang, useStrings } from '@/lib/i18n';
import { useUi } from '@/state/ui';
import { Chip, IconButton, Screen, Spinner, cx } from '@/ui';
import { saveToGallery } from './gallery';
import { strings } from './strings';
import { clockTime } from './timeline';

export interface PhotoViewerProps {
  message: Message;
  senderName: string;
  onClose(): void;
}

/** Full-screen photo: the blurred thumbnail holds the frame until the real picture is in. */
export function PhotoViewer({ message, senderName, onClose }: PhotoViewerProps) {
  const t = useStrings(strings);
  const lang = useLang();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const body = message.body.kind === 'photo' ? message.body : null;

  const save = async (): Promise<void> => {
    if (!body || saving) return;
    setSaving(true);
    try {
      const blob = await (await fetch(body.url)).blob();
      const how = await saveToGallery(blob);
      if (how === 'failed') useUi.getState().toast(t.saveFailed, 'warn');
      else useUi.getState().toast(t.saved[how], 'ok');
    } catch {
      useUi.getState().toast(t.saveFailed, 'warn');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      embedded={false}
      immersive
      variant="cover"
      scroll={false}
      padded={false}
      onBack={onClose}
      ariaLabel={t.photoBy(senderName)}
      right={
        body ? (
          <IconButton label={t.savePhoto} busy={saving} onClick={() => void save()}>
            <Download size={20} strokeWidth={2.2} />
          </IconButton>
        ) : null
      }
    >
      <div className="chat-viewer">
        {body ? (
          <>
            {body.thumb ? <img className="chat-viewer__thumb" src={body.thumb} alt="" draggable={false} /> : null}
            <img
              className={cx('chat-viewer__full', loaded && 'is-loaded')}
              src={body.url}
              alt={t.photoBy(senderName)}
              draggable={false}
              onLoad={() => setLoaded(true)}
            />
            {loaded ? null : (
              <span className="chat-viewer__busy">
                <Spinner size={28} />
              </span>
            )}
            <div className="chat-viewer__caption">
              <Chip glass>
                <span className="t-num">
                  {senderName} · {clockTime(message.sentAt, lang)}
                </span>
              </Chip>
            </div>
          </>
        ) : null}
      </div>
    </Screen>
  );
}
