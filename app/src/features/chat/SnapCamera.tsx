import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUp, CameraOff, CircleAlert, CloudOff, Images, RotateCcw, SwitchCamera, Zap, ZapOff } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { useChat } from '@/state/chat';
import { useLink } from '@/state/link';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { Button, Chip, EmptyState, IconButton, Screen, TextField, cx, haptic, spring } from '@/ui';
import { makeShot, shotFromFile } from './image';
import type { Shot } from './image';
import { convInfo, useProfiles } from './profiles';
import { sendPhoto } from './sendPhoto';
import { strings } from './strings';
import { useKeyboard } from './useKeyboard';
import './chat.css';

type Facing = 'environment' | 'user';
type CamState = 'starting' | 'live' | 'denied' | 'missing' | 'error';

/** `torch` is a Chromium extension that the DOM typings do not list. */
type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraint = MediaTrackConstraintSet & { torch?: boolean };

const NO_MEMBERS: string[] = [];
const FLASH_WARMUP_MS = 260;
const MAX_CAPTION = 300;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classify(err: unknown): CamState {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'missing';
  return 'error';
}

function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/**
 * Snapchat-style camera: live viewfinder, shutter, flip, flash; then a preview
 * with a caption and Send. Sending saves to the gallery and queues the upload,
 * so the photo is safe even when there is no signal.
 */
export function SnapCamera({ convId }: { convId: string }) {
  const t = useStrings(strings);
  const me = useSession((s) => s.me?.id ?? null);
  const conv = useChat((s) => s.conversations.find((c) => c.id === convId));
  const profiles = useProfiles(conv?.memberIds ?? NO_MEMBERS);
  const title = useMemo(
    () => (conv ? convInfo(conv, me, profiles, conv.kind === 'group' ? t.group : t.unknown).title : ''),
    [conv, me, profiles, t],
  );
  const link = useLink((s) => s.status);
  const keyboard = useKeyboard();

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facing, setFacing] = useState<Facing>('environment');
  const [cam, setCam] = useState<CamState>('starting');
  const [torch, setTorch] = useState(false);
  const [flash, setFlash] = useState(false);
  const [blink, setBlink] = useState(0);
  const [screenFlash, setScreenFlash] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [caption, setCaption] = useState('');
  // Bumped to restart the camera (flip, back from background, retry).
  const [session, setSession] = useState(0);

  const previewUrl = useMemo(() => (shot ? URL.createObjectURL(shot.blob) : null), [shot]);
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  // ── camera lifecycle ──
  useEffect(() => {
    let cancelled = false;
    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!media?.getUserMedia) {
      setCam('missing');
      return;
    }
    setCam('starting');
    setTorch(false);
    media
      .getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      .then(async (stream) => {
        if (cancelled) {
          stopStream(stream);
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as TorchCapabilities;
        setTorch(caps.torch === true);
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // Muted inline video may still autoplay once metadata arrives.
          }
        }
        if (!cancelled) setCam('live');
      })
      .catch((err: unknown) => {
        if (!cancelled) setCam(classify(err));
      });
    return () => {
      cancelled = true;
      stopStream(streamRef.current);
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [facing, session]);

  // Android hands the camera to other apps in the background: release it and take it back on return.
  useEffect(() => {
    const onVisibility = (): void => {
      if (document.hidden) {
        stopStream(streamRef.current);
        streamRef.current = null;
      } else if (!streamRef.current) {
        setSession((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const setTorchOn = useCallback(async (on: boolean): Promise<void> => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: on } as TorchConstraint] });
    } catch {
      // Torch is a nicety; the photo is still taken.
    }
  }, []);

  // ── actions ──
  const capture = async (): Promise<void> => {
    const video = videoRef.current;
    if (!video || cam !== 'live' || capturing) return;
    setCapturing(true);
    haptic('medium');
    const selfie = facing === 'user';
    try {
      if (flash && selfie) {
        // No front LED: light the face with the screen.
        setScreenFlash(true);
        await wait(FLASH_WARMUP_MS);
      } else if (flash && torch) {
        await setTorchOn(true);
        await wait(FLASH_WARMUP_MS);
      }
      const next = await makeShot(video, video.videoWidth, video.videoHeight, { mirror: selfie });
      setBlink((n) => n + 1);
      setShot(next);
      setCaption('');
    } catch {
      useUi.getState().toast(t.captureFailed, 'error');
    } finally {
      setScreenFlash(false);
      if (flash && torch && !selfie) void setTorchOn(false);
      setCapturing(false);
    }
  };

  const flip = (): void => {
    haptic('selection');
    setFacing((f) => (f === 'user' ? 'environment' : 'user'));
  };

  const pick = (): void => fileRef.current?.click();

  const onFile = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCapturing(true);
    shotFromFile(file)
      .then((next) => {
        setShot(next);
        setCaption('');
      })
      .catch(() => useUi.getState().toast(t.pickFailed, 'error'))
      .finally(() => setCapturing(false));
  };

  const retake = (): void => {
    haptic('light');
    setShot(null);
    setCaption('');
  };

  const send = (): void => {
    if (!shot) return;
    sendPhoto(convId, shot, caption.slice(0, MAX_CAPTION));
    haptic('success');
    useUi.getState().close();
  };

  // ── render ──
  const flashAvailable = cam === 'live' && (torch || facing === 'user');
  const reviewing = shot !== null && previewUrl !== null;

  const right = reviewing ? (
    <IconButton label={t.retake} variant="glass" onClick={retake}>
      <RotateCcw size={20} strokeWidth={2.3} />
    </IconButton>
  ) : flashAvailable ? (
    <IconButton
      label={flash ? t.flashOn : t.flashOff}
      variant="glass"
      active={flash}
      onClick={() => setFlash((f) => !f)}
    >
      {flash ? <Zap size={20} strokeWidth={2.3} /> : <ZapOff size={20} strokeWidth={2.3} />}
    </IconButton>
  ) : null;

  let stateView = null;
  if (!reviewing && cam !== 'live') {
    const chooser = (
      <Button variant="secondary" icon={<Images size={18} />} onClick={pick} busy={capturing}>
        {t.pickPhoto}
      </Button>
    );
    if (cam === 'starting') stateView = <EmptyState busy title={t.cameraStarting} />;
    else if (cam === 'denied')
      stateView = (
        <EmptyState icon={<CameraOff />} title={t.cameraDeniedTitle} body={t.cameraDeniedBody} action={chooser} />
      );
    else if (cam === 'missing')
      stateView = (
        <EmptyState icon={<CameraOff />} title={t.cameraMissingTitle} body={t.cameraMissingBody} action={chooser} />
      );
    else
      stateView = (
        <EmptyState
          tone="error"
          icon={<CircleAlert />}
          title={t.captureFailed}
          action={
            <div className="snap__state-actions">
              <Button variant="secondary" onClick={() => setSession((n) => n + 1)}>
                {t.retry}
              </Button>
              {chooser}
            </div>
          }
        />
      );
  }

  return (
    <Screen
      immersive
      variant="cover"
      scroll={false}
      padded={false}
      ariaLabel={t.camera}
      center={title ? <Chip glass>{t.to(title)}</Chip> : null}
      right={right}
    >
      <div className="snap">
        <video
          ref={videoRef}
          className={cx('snap__video', facing === 'user' && 'is-mirrored', (reviewing || cam !== 'live') && 'is-hidden')}
          playsInline
          muted
          autoPlay
          aria-hidden="true"
        />

        {reviewing ? <img className="snap__still" src={previewUrl} alt={t.camera} /> : null}

        {stateView ? <div className="snap__state">{stateView}</div> : null}

        <AnimatePresence>
          {blink > 0 ? (
            <motion.div
              key={blink}
              className="snap__flash"
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
            />
          ) : null}
          {screenFlash ? (
            <motion.div
              key="screen-flash"
              className="snap__flash"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.08 }}
            />
          ) : null}
        </AnimatePresence>

        <AnimatePresence mode="wait" initial={false}>
          {reviewing ? (
            <motion.div
              key="preview"
              className={cx('snap__preview-bar', keyboard.open && 'is-keyboard')}
              style={keyboard.inset > 0 ? { paddingBottom: keyboard.inset + 12 } : undefined}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={spring}
            >
              <div className="snap__note">
                <Chip glass size="sm" tone={link === 'online' ? 'ok' : 'warn'} icon={link === 'online' ? undefined : <CloudOff size={13} />}>
                  {link === 'online' ? t.previewOnline : t.previewQueued}
                </Chip>
              </div>
              <div className="snap__send-row">
                <TextField
                  className="snap__caption"
                  value={caption}
                  onChange={setCaption}
                  ariaLabel={t.caption}
                  placeholder={t.caption}
                  shape="pill"
                  maxLength={MAX_CAPTION}
                  enterKeyHint="send"
                  autoCapitalize="sentences"
                  onSubmit={send}
                />
                <IconButton label={t.sendPhoto} variant="accent" onClick={send}>
                  <ArrowUp size={22} strokeWidth={2.6} />
                </IconButton>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="controls"
              className="snap__controls"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={spring}
            >
              <IconButton label={t.pickPhoto} variant="glass" onClick={pick} disabled={capturing}>
                <Images size={21} strokeWidth={2.2} />
              </IconButton>
              <button
                type="button"
                className="snap__shutter"
                aria-label={t.shutter}
                disabled={cam !== 'live' || capturing}
                onClick={() => void capture()}
              >
                <span className="snap__shutter-core" />
              </button>
              <IconButton label={t.flip} variant="glass" onClick={flip} disabled={capturing || cam === 'missing'}>
                <SwitchCamera size={21} strokeWidth={2.2} />
              </IconButton>
            </motion.div>
          )}
        </AnimatePresence>

        <input ref={fileRef} className="snap__file" type="file" accept="image/*" onChange={onFile} tabIndex={-1} />
      </div>
    </Screen>
  );
}
