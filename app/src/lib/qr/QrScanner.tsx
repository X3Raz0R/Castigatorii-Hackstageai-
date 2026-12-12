import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CameraOff, Flashlight, FlashlightOff, Keyboard, RefreshCw } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { Button, IconButton, Spinner, cx, haptic } from '@/ui';
import { qrStrings } from './strings';
import './qr.css';

export type ScannerErrorCode = 'denied' | 'no_camera' | 'insecure' | 'busy' | 'unknown';

export interface QrScannerProps {
  /** Raw text of a decoded QR. Fires once per code: again only after it left the frame. False: not for us. */
  onResult(text: string): boolean | void;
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

/** Pause between two readings; one reading takes 10 to 60 ms on a phone. */
const PAUSE_MS = 60;
const BUSY_RETRY_MS = 800;
const CAMERA = { width: { ideal: 1920 }, height: { ideal: 1080 } };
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

/**
 * Where jsQR looks, one after the other. A code on a screen a few steps away is
 * small, so the centre is read at full detail; the wider looks find a big or an
 * off-centre one. `part`: share of the short side, 0 = the whole frame.
 */
const LOOKS: readonly { part: number; px: number; invert: boolean }[] = [
  { part: 0.55, px: 640, invert: false },
  { part: 1, px: 800, invert: false },
  { part: 0.55, px: 640, invert: true },
  { part: 0, px: 1100, invert: false },
  { part: 0.3, px: 480, invert: false },
  { part: 1, px: 800, invert: true },
];

type Phase = 'starting' | 'live' | ScannerErrorCode;
type Torch = 'none' | 'off' | 'on';

/**
 * Live QR scanner: back camera with continuous focus, the platform's decoder when
 * there is one, and jsQR beside it (Android's WebView has no decoder of its own).
 */
export function QrScanner({ onResult, onError, paused = false, busy = false, hint, onManual, manualLabel, className }: QrScannerProps) {
  const t = useStrings(qrStrings);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const focuses = useRef(false);
  const [phase, setPhase] = useState<Phase>('starting');
  const [torch, setTorch] = useState<Torch>('none');
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const [hit, setHit] = useState<'ok' | 'foreign' | null>(null);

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
    let look = 0;
    void loadJsQr();

    const readFrame = async (source: HTMLVideoElement): Promise<string | null> => {
      if (detector) {
        try {
          const codes = await detector.detect(source);
          // Nothing found is no proof: some decoders skip inverted codes, or miss a module they need.
          if (codes[0]?.rawValue) return codes[0].rawValue;
        } catch {
          detector = null;
        }
      }
      if (!ctx) return null;
      const { videoWidth: w, videoHeight: h } = source;
      const { part, px, invert } = LOOKS[look++ % LOOKS.length];
      const side = Math.min(w, h) * part;
      const [sw, sh] = part ? [side, side] : [w, h];
      const k = Math.min(1, px / Math.max(sw, sh));
      const [dw, dh] = [Math.round(sw * k), Math.round(sh * k)];
      if (canvas.width !== dw || canvas.height !== dh) {
        canvas.width = dw;
        canvas.height = dh;
      }
      ctx.drawImage(source, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, dw, dh);
      const image = ctx.getImageData(0, 0, dw, dh);
      const jsQR = await loadJsQr();
      // Not 'onlyInvert': jsQR 1.4 throws on it.
      return jsQR(image.data, dw, dh, { inversionAttempts: invert ? 'invertFirst' : 'dontInvert' })?.data || null;
    };

    const tick = async () => {
      if (cancelled) return;
      // Still in front of the lens while the parent deals with it: not a new sighting.
      if (live.current.blocked) lastSeen = Date.now();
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
            const ours = live.current.onResult(text) !== false;
            haptic(ours ? 'medium' : 'warning');
            setHit(ours ? 'ok' : 'foreign');
            clearTimeout(hitTimer);
            hitTimer = setTimeout(() => setHit(null), HIT_FLASH_MS);
          }
        }
      }
      timer = setTimeout(tick, PAUSE_MS);
    };

    const start = async () => {
      const unavailable = cameraUnavailable();
      if (unavailable) {
        fail(unavailable);
        return;
      }
      const ask = () => navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, ...CAMERA } });
      try {
        stream = await ask().catch(async (err: unknown) => {
          if (classifyCameraError(err) !== 'busy') throw err;
          // The camera screen closed its own a moment ago and Android is still letting go of it.
          await new Promise((r) => setTimeout(r, BUSY_RETRY_MS));
          return cancelled ? null : ask();
        });
        if (!stream) return;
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
      const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] }) | undefined;
      setTorch(caps?.torch ? 'off' : 'none');
      focuses.current = !!caps?.focusMode?.includes('continuous');
      if (track && focuses.current) void tune(track, false).catch(() => {});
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

  /** Every call replaces the previous constraints, so it names them all. */
  const tune = (track: MediaStreamTrack, light: boolean): Promise<void> =>
    track.applyConstraints({
      ...CAMERA,
      advanced: [{ ...(focuses.current ? { focusMode: 'continuous' } : {}), ...(torch !== 'none' || light ? { torch: light } : {}) } as MediaTrackConstraintSet],
    });

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = torch !== 'on';
    try {
      await tune(track, next);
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
          <div className={cx('qr-scan__frame', hit && 'is-hit', hit === 'foreign' && 'is-foreign', (busy || paused) && 'is-held')} aria-hidden="true">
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
