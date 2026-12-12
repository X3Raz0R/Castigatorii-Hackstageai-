import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useStrings } from '@/lib/i18n';
import { classifyCameraError, stopStream } from '@/lib/qr';
import type { ScannerErrorCode } from '@/lib/qr';
import { pushDismiss } from '@/ui/dismiss';
import { Button, Spinner, haptic, spring } from '@/ui';
import { encodeAvatar } from './photo';
import { strings } from './strings';

export interface SelfieCameraProps {
  /** A ready `Profile.photo` data URL. */
  onCapture(dataUrl: string): void;
  onCancel(): void;
  /** The camera could not start (denied, busy, missing); the parent offers the file picker. */
  onFailed(code: ScannerErrorCode): void;
}

/** Full-screen front-camera capture with a round preview — what you see is the avatar you get. */
export function SelfieCamera({ onCapture, onCancel, onFailed }: SelfieCameraProps) {
  const t = useStrings(strings);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const callbacks = useRef({ onCancel, onFailed });
  callbacks.current = { onCancel, onFailed };

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    const video = videoRef.current;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        });
      } catch (err) {
        if (!cancelled) callbacks.current.onFailed(classifyCameraError(err));
        return;
      }
      if (cancelled || !video) {
        stopStream(stream);
        return;
      }
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // muted inline video; frames arrive regardless
      }
      if (!cancelled) setReady(true);
    })();

    return () => {
      cancelled = true;
      stopStream(stream);
      if (video) video.srcObject = null;
    };
  }, []);

  // Android back closes the camera, not the app.
  useEffect(() => pushDismiss(() => callbacks.current.onCancel()), []);

  const shoot = () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const dataUrl = encodeAvatar(video, { mirror: true });
    if (dataUrl === '') {
      onFailed('unknown');
      return;
    }
    haptic('success');
    onCapture(dataUrl);
  };

  return createPortal(
    <motion.div
      className="ob-selfie"
      role="dialog"
      aria-modal="true"
      aria-label={t.camera.title}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={spring}
    >
      <div className="ob-selfie__stage">
        <motion.div className="ob-selfie__lens" initial={{ scale: 0.9 }} animate={{ scale: 1 }} transition={spring}>
          <video ref={videoRef} playsInline muted autoPlay aria-hidden="true" />
          {!ready ? (
            <span className="ob-selfie__busy" role="status" aria-label={t.camera.starting}>
              <Spinner size={28} />
            </span>
          ) : null}
        </motion.div>
      </div>
      <div className="ob-selfie__controls">
        <button type="button" className="ob-selfie__shutter" aria-label={t.camera.shutter} disabled={!ready} onClick={shoot}>
          <span />
        </button>
        <Button variant="ghost" onClick={onCancel}>
          {t.camera.cancel}
        </Button>
      </div>
    </motion.div>,
    document.body,
  );
}
