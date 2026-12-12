import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CameraOff, Flashlight, FlashlightOff, Keyboard, RefreshCw } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { Button, IconButton, Spinner, cx, haptic } from '@/ui';
import { qrStrings } from './strings';
import './qr.css';

export type ScannerErrorCode = 'denied' | 'no_camera' | 'insecure' | 'busy' | 'unknown';

export interface QrScannerProps {
  /** Raw text of a decoded QR. Fires once per code: again only after it left the frame. */
  onResult(text: string): void;
  onError?(code: ScannerErrorCode): void;
  /** Keep the camera on but stop reading (the parent is showing a result). */
  paused?: boolean;
  /** Spinner in the viewfinder; also stops reading. */
  busy?: boolean;
  /** Line under the viewfinder; defaults to "Point the camera at the QR code". */
  hint?: ReactNode;
  /** The "type the code instead" path, offered in every state including camera errors. */
  onManual?(): void;
  manualLabel?: string;
  className?: string;
}

/** ~8 frames a second: plenty for a code held still, light on battery and heat. */
const FRAME_MS = 125;
/** Side of the square the frame is downscaled to before decoding. */
const DECODE_PX = 420;
/** A code must be out of sight this long before it can fire again. */
const REARM_MS = 1500;
const HIT_FLASH_MS = 700;

// The Shape Detection API is not in lib.dom yet.
interface DetectedCode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedCode[]>;
}
interface BarcodeDetectorCtor {
  new (options?: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?(): Promise<string[]>;
}

// jsQR is only the fallback decoder, so it stays out of the startup bundle.
let jsQrModule: Promise<typeof import('jsqr').default> | null = null;
function loadJsQr(): Promise<typeof import('jsqr').default> {
  jsQrModule ??= import('jsqr').then((m) => m.default);
  return jsQrModule;
}

/** The platform's native decoder (fast on Android), or null to use jsQR. */
async function nativeDetector(): Promise<BarcodeDetectorLike | null> {
  const Ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const formats = (await Ctor.getSupportedFormats?.()) ?? [];
    return formats.includes('qr_code') ? new Ctor({ formats: ['qr_code'] }) : null;
  } catch {
    return null;
  }
}

/** Maps a getUserMedia failure to something we can explain. Shared with the selfie camera. */
export function classifyCameraError(err: unknown): ScannerErrorCode {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'no_camera';
  if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') return 'busy';
  return 'unknown';
}

/** Why the camera cannot even be asked for, or null when it can. */
export function cameraUnavailable(): ScannerErrorCode | null {
  if (typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function') return null;
  // getUserMedia is hidden on plain-http pages (a phone opening the dev server over the LAN).
  return typeof window !== 'undefined' && window.isSecureContext === false ? 'insecure' : 'no_camera';
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

type Phase = 'starting' | 'live' | ScannerErrorCode;
type Torch = 'none' | 'off' | 'on';

/**
 * Live QR scanner: back camera, native decoder when the platform has one, jsQR
 * on a downscaled centre crop otherwise. The video is `object-fit: cover` in a
 * square, so what is decoded is exactly what the viewfinder shows.
 */
export function QrScanner({ onResult, onError, paused = false, busy = false, hint, onManual, manualLabel, className }: QrScannerProps) {
  const t = useStrings(qrStrings);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [phase, setPhase] = useState<Phase>('starting');
  const [torch, setTorch] = useState<Torch>('none');
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const [hit, setHit] = useState(false);

  // Latest props for the long-lived decode loop.
  const live = useRef({ onResult, onError, blocked: paused || busy });
  live.current = { onResult, onError, blocked: paused || busy };

  // Release the camera while the app is in the background; reopen when it returns.
  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (hidden) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let hitTimer: ReturnType<typeof setTimeout> | undefined;
    const video = videoRef.current;

    setPhase('starting');
    setTorch('none');

    const fail = (code: ScannerErrorCode) => {
      if (cancelled) return;
      setPhase(code);
      live.current.onError?.(code);
    };

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let detector: BarcodeDetectorLike | null = null;
    let lastText = '';
    let lastSeen = 0;

    const readFrame = async (source: HTMLVideoElement): Promise<string | null> => {
      if (detector) {
        try {
          const codes = await detector.detect(source);
          return codes[0]?.rawValue || null;
        } catch {
          detector = null; // e.g. the vision module is not downloaded: use jsQR from now on
        }
      }
      if (!ctx) return null;
      const side = Math.min(source.videoWidth, source.videoHeight);
      const out = Math.min(DECODE_PX, side);
      if (canvas.width !== out) {
        canvas.width = out;
        canvas.height = out;
      }
      ctx.drawImage(source, (source.videoWidth - side) / 2, (source.videoHeight - side) / 2, side, side, 0, 0, out, out);
      const image = ctx.getImageData(0, 0, out, out);
      const jsQR = await loadJsQr();
      return jsQR(image.data, out, out, { inversionAttempts: 'dontInvert' })?.data || null;
    };

    const tick = async () => {
      if (cancelled) return;
      const started = performance.now();
      if (video && !live.current.blocked && video.readyState >= 2 && video.videoWidth > 0) {
        let text: string | null = null;
        try {
          text = await readFrame(video);
        } catch {
          text = null;
        }
        if (cancelled) return;
        const now = Date.now();
        if (text) {
          const rearmed = text !== lastText || now - lastSeen > REARM_MS;
          lastText = text;
          lastSeen = now;
          if (rearmed && !live.current.blocked) {
            haptic('medium');
            setHit(true);
            clearTimeout(hitTimer);
            hitTimer = setTimeout(() => setHit(false), HIT_FLASH_MS);
            live.current.onResult(text);
          }
        }
      }
      timer = setTimeout(tick, Math.max(0, FRAME_MS - (performance.now() - started)));
    };

    const start = async () => {
      const unavailable = cameraUnavailable();
      if (unavailable) {
        fail(unavailable);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
      } catch (err) {
        fail(classifyCameraError(err));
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
        // A muted inline video is allowed to autoplay; if it still refuses, the loop waits for frames.
      }
      if (cancelled) return;

      const track = stream.getVideoTracks()[0] ?? null;
      trackRef.current = track;
      const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      setTorch(caps?.torch ? 'off' : 'none');
      // The OS can take the camera away (another app, a call).
      track?.addEventListener('ended', () => fail('busy'));
      detector = await nativeDetector();
      if (cancelled) return;
      setPhase('live');
      void tick();
    };

    void start();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(hitTimer);
      stopStream(stream);
      trackRef.current = null;
      if (video) video.srcObject = null;
    };
  }, [attempt, hidden]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = torch !== 'on';
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next ? 'on' : 'off');
    } catch {
      setTorch('none');
    }
  };

  const failed = phase !== 'starting' && phase !== 'live';
  const manual = manualLabel ?? t.manual;

  return (
    <div className={cx('qr-scan r-28', failed && 'is-failed', className)} role="group" aria-label={t.viewfinder}>
      <video ref={videoRef} className="qr-scan__video" playsInline muted autoPlay aria-hidden="true" />

      {failed ? (
        <div className="qr-scan__fallback" role="alert">
          <span className="qr-scan__fallback-icon" aria-hidden="true">
            <CameraOff size={26} strokeWidth={2} />
          </span>
          <p className="t-headline">{t.errors[phase].title}</p>
          <p className="t-footnote t-2">{t.errors[phase].body}</p>
          <div className="qr-scan__fallback-actions">
            {onManual ? (
              <Button size="sm" icon={<Keyboard size={16} />} onClick={onManual}>
                {manual}
              </Button>
            ) : null}
            {phase !== 'insecure' ? (
              <Button size="sm" variant="secondary" icon={<RefreshCw size={16} />} onClick={() => setAttempt((n) => n + 1)}>
                {t.retry}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <div className={cx('qr-scan__frame', hit && 'is-hit', (busy || paused) && 'is-held')} aria-hidden="true">
            <span className="qr-scan__corner qr-scan__corner--tl" />
            <span className="qr-scan__corner qr-scan__corner--tr" />
            <span className="qr-scan__corner qr-scan__corner--br" />
            <span className="qr-scan__corner qr-scan__corner--bl" />
            {busy || phase === 'starting' ? (
              <span className="qr-scan__busy">
                <Spinner size={28} />
              </span>
            ) : null}
          </div>

          {torch !== 'none' ? (
            <IconButton
              className="qr-scan__torch"
              label={torch === 'on' ? t.torchOff : t.torchOn}
              active={torch === 'on'}
              onClick={() => void toggleTorch()}
            >
              {torch === 'on' ? <Flashlight size={20} /> : <FlashlightOff size={20} />}
            </IconButton>
          ) : null}

          <div className="qr-scan__foot">
            <p className="qr-scan__hint t-footnote" role="status">
              {phase === 'starting' ? t.starting : (hint ?? t.hint)}
            </p>
            {onManual ? (
              <button type="button" className="qr-scan__manual glass t-footnote" onClick={onManual}>
                <Keyboard size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>{manual}</span>
              </button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
