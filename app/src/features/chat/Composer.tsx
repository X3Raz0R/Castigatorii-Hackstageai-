import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ArrowUp, Camera, ChevronLeft, Mic, Plus } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { useChat } from '@/state/chat';
import { useUi } from '@/state/ui';
import { IconButton, TextField, cx, haptic } from '@/ui';
import { strings } from './strings';
import { formatDuration } from './timeline';
import { LIVE_BARS, MAX_VOICE_MS, useVoiceRecorder } from './useVoiceRecorder';
import type { RecorderError, VoiceClip } from './useVoiceRecorder';

export interface ComposerProps {
  convId: string;
  /** Drops the bottom safe-area padding: the keyboard already covers that strip. */
  keyboardOpen: boolean;
  onShare(): void;
}

const MAX_TEXT = 2000;
/** Sliding the held mic this far left throws the recording away. */
const CANCEL_PX = 96;
const MAX_FIELD_PX = 112;

/** Unsent text per conversation, so leaving a chat does not lose what was typed. */
const drafts = new Map<string, string>();

const growsNatively = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');

/** A hardware keyboard sends on Enter; on a phone Enter is a new line and the button sends. */
function hasHardwareKeyboard(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

interface Hold {
  pointerId: number;
  startX: number;
}

export function Composer({ convId, keyboardOpen, onShare }: ComposerProps) {
  const t = useStrings(strings);
  const [text, setText] = useState(() => drafts.get(convId) ?? '');
  const [slide, setSlide] = useState(0);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const hold = useRef<Hold | null>(null);
  const enterSends = useRef(hasHardwareKeyboard()).current;

  const hasText = text.trim().length > 0;

  const textRef = useRef(text);
  textRef.current = text;
  useEffect(
    () => () => {
      if (textRef.current.trim()) drafts.set(convId, textRef.current);
      else drafts.delete(convId);
    },
    [convId],
  );

  // WebViews without `field-sizing: content` need the height set by hand.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || growsNatively) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_FIELD_PX)}px`;
  }, [text]);

  const sendClip = useCallback(
    (clip: VoiceClip) => {
      useChat.getState().sendMedia(convId, 'voice', clip.blob, { durationMs: clip.durationMs, waveform: clip.waveform });
      haptic('success');
    },
    [convId],
  );

  const recorder = useVoiceRecorder((clip) => {
    // The one-minute cap ended it while the finger was still down.
    hold.current = null;
    setSlide(0);
    if (!clip) return;
    sendClip(clip);
    useUi.getState().toast(t.maxReached, 'info');
  });
  const recording = recorder.phase === 'recording';

  const sendText = (): void => {
    const body = text.trim();
    if (!body) return;
    useChat.getState().send(convId, { kind: 'text', text: body });
    setText('');
    drafts.delete(convId);
    haptic('light');
    // Keep the keyboard up for the next message.
    inputRef.current?.focus({ preventScroll: true });
  };

  const micError = (code: RecorderError): void => {
    const message = code === 'denied' ? t.micDenied : code === 'unsupported' ? t.micUnsupported : t.micFailed;
    useUi.getState().toast(message, code === 'denied' ? 'warn' : 'error');
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    // Never let the button take focus: that would drop the keyboard.
    e.preventDefault();
    if (hasText || hold.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety; pointerup on the button still ends the hold.
    }
    hold.current = { pointerId: e.pointerId, startX: e.clientX };
    setSlide(0);
    haptic('medium');
    void recorder.start().then((result) => {
      if (result === true || result === 'aborted') return;
      hold.current = null;
      micError(result);
    });
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    const h = hold.current;
    if (!h || e.pointerId !== h.pointerId) return;
    const dx = Math.min(0, e.clientX - h.startX);
    setSlide(dx);
    if (dx <= -CANCEL_PX) {
      hold.current = null;
      recorder.cancel();
      setSlide(0);
      haptic('warning');
      useUi.getState().toast(t.recordingCancelled, 'info');
    }
  };

  /** Finger lifted: send what was recorded, or explain the gesture after a mere tap. */
  const release = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    const h = hold.current;
    if (!h || e.pointerId !== h.pointerId) return;
    hold.current = null;
    setSlide(0);
    void recorder.finish().then((clip) => {
      if (clip) sendClip(clip);
      else useUi.getState().toast(t.holdToRecord, 'info');
    });
  };

  /** The system took the gesture away (a permission prompt, a notification shade). */
  const abort = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    const h = hold.current;
    if (!h || e.pointerId !== h.pointerId) return;
    hold.current = null;
    setSlide(0);
    recorder.cancel();
  };

  const openCamera = (): void => {
    inputRef.current?.blur();
    useUi.getState().open({ kind: 'camera', convId });
  };

  const cancelRatio = Math.min(1, -slide / CANCEL_PX);
  const level = recorder.levels[recorder.levels.length - 1] ?? 0;
  const remainingMs = MAX_VOICE_MS - recorder.elapsedMs;

  return (
    <div className={cx('chat-composer', keyboardOpen && 'is-keyboard', recording && 'is-recording')}>
      {recording ? (
        <div
          className="chat-rec"
          role="status"
          aria-label={t.recordingAria}
          style={{ transform: `translateX(${slide * 0.4}px)`, opacity: 1 - cancelRatio * 0.7 }}
        >
          <span className="chat-rec__dot" aria-hidden="true" />
          <span className={cx('chat-rec__time t-num t-callout', remainingMs <= 10_000 && 'is-ending')}>
            {formatDuration(recorder.elapsedMs)}
          </span>
          <div className="chat-rec__wave" aria-hidden="true">
            {Array.from({ length: LIVE_BARS }, (_, i) => {
              const value = recorder.levels[recorder.levels.length - LIVE_BARS + i] ?? 0;
              return <span key={i} className="chat-rec__bar" style={{ height: `${Math.max(8, Math.round(value * 100))}%` }} />;
            })}
          </div>
          <span className="chat-rec__hint t-footnote">
            <ChevronLeft size={14} strokeWidth={2.6} aria-hidden="true" />
            {t.slideToCancel}
          </span>
        </div>
      ) : (
        <>
          <IconButton label={t.shareMeetingPoint} variant="plain" onClick={onShare}>
            <Plus size={24} strokeWidth={2.2} />
          </IconButton>
          <div className={cx('chat-composer__extra', hasText && 'is-collapsed')} aria-hidden={hasText || undefined}>
            <IconButton label={t.openCamera} variant="plain" onClick={openCamera} tabIndex={hasText ? -1 : undefined}>
              <Camera size={23} strokeWidth={2.1} />
            </IconButton>
          </div>
          <TextField
            className="chat-composer__field"
            value={text}
            onChange={setText}
            ariaLabel={t.message}
            placeholder={t.message}
            multiline
            maxRows={5}
            maxLength={MAX_TEXT}
            shape="pill"
            autoCapitalize="sentences"
            enterKeyHint={enterSends ? 'send' : 'enter'}
            onSubmit={enterSends ? sendText : undefined}
            inputRef={inputRef}
          />
        </>
      )}

      <div className="chat-composer__action" style={{ transform: `translateX(${slide}px)` }}>
        {recording ? (
          <span className="chat-composer__halo" aria-hidden="true" style={{ transform: `scale(${1.5 + level * 1.1})` }} />
        ) : null}
        <IconButton
          label={hasText ? t.send : t.recordVoice}
          variant={hasText || recording ? 'accent' : 'filled'}
          className="chat-composer__send"
          busy={recorder.phase === 'starting' && !hasText ? undefined : false}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={abort}
          onLostPointerCapture={release}
          onMouseDown={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          onClick={hasText ? sendText : undefined}
        >
          {hasText ? <ArrowUp size={22} strokeWidth={2.6} /> : <Mic size={21} strokeWidth={2.2} />}
        </IconButton>
      </div>
    </div>
  );
}
