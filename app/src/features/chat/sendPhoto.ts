/**
 * Sending a snap: it goes into the outbox at once (shown immediately, uploaded
 * when the link is `online`) and is saved to the phone in the background.
 */
import { create } from 'zustand';
import { getStrings } from '@/lib/i18n';
import { readJson, writeJson } from '@/lib/storage';
import { useChat } from '@/state/chat';
import { useUi } from '@/state/ui';
import { saveToGallery } from './gallery';
import type { SavedHow } from './gallery';
import type { Shot } from './image';
import { strings } from './strings';

const SAVED_KEY = 'nibi:chat:saved';
const MAX_REMEMBERED = 200;

interface SavedState {
  /** Message id → where its photo was saved on this phone. */
  byId: Record<string, SavedHow>;
}

/** Lets a queued photo say "Saved to gallery · will send when signal is good". */
export const useSavedPhotos = create<SavedState>()(() => ({
  byId: readJson<Record<string, SavedHow>>(SAVED_KEY, {}),
}));

function remember(messageId: string, how: SavedHow): void {
  const entries = Object.entries({ ...useSavedPhotos.getState().byId, [messageId]: how });
  const byId = Object.fromEntries(entries.slice(-MAX_REMEMBERED));
  useSavedPhotos.setState({ byId });
  writeJson(SAVED_KEY, byId);
}

export function sendPhoto(convId: string, shot: Shot, caption: string): void {
  const chat = useChat.getState();
  const before = new Set((chat.messages[convId] ?? []).map((m) => m.id));
  chat.sendMedia(convId, 'photo', shot.blob, { w: shot.w, h: shot.h, thumb: shot.thumb });
  // `sendMedia` adds the optimistic message synchronously but does not return its id.
  const created = (useChat.getState().messages[convId] ?? []).find(
    (m) => !before.has(m.id) && m.body.kind === 'photo',
  );

  // The photo body has no caption field, so the caption follows as its own bubble.
  const text = caption.trim();
  if (text) chat.send(convId, { kind: 'text', text });

  void saveToGallery(shot.blob).then((how) => {
    const t = getStrings(strings);
    if (how === 'failed') {
      useUi.getState().toast(t.saveFailed, 'warn');
      return;
    }
    if (created) remember(created.id, how);
    useUi.getState().toast(t.saved[how], 'ok');
  });
}
