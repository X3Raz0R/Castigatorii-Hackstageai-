import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { targetKey } from '@shared/v2';
import type { Shot, Target } from '@shared/v2';
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react';
import { Image, Images, Settings, UserRound } from 'lucide-react';
import { BLANK_POSTER } from '@/lib/blankPoster';
import { InsetSquare } from '@/features/albums/InsetSquare';
import { ShotImage } from '@/features/albums/ShotImage';
import { TargetBadge } from '@/features/crew/TargetCover';
import { uuid } from '@/lib/ids';
import { currentZoneId } from '@/lib/location';
import { targetName, useCrew } from '@/state/crew';
import { useCameraPrefs } from '@/state/cameraPrefs';
import { useGuest } from '@/state/guest';
import { loadSamples } from '@/state/samples';
import { useSession } from '@/state/session';
import { useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, cx, haptic, reducedTween, spring, useViewportHeight, useViewportWidth } from '@/ui';
import { aspectOf } from './capture';
import { DoubleCameraIcon } from './DoubleCameraIcon';
import { SpottedCard } from './SpottedCard';
import { useCamera } from './useCamera';
import type { CameraPhase } from './useCamera';
import { useSpotted } from './useSpotted';
import './camera.css';

type Mode = 'photo' | 'video';
type Job = 'photo' | 'pair' | 'mic' | 'clip' | null;

const CLIP_MS = 15_000;
const PAIR_MS = 2_000;
const DOUBLE_TAP_MS = 300;

/** The home screen: the live picture, and only what is needed to take one. */
export function CameraScreen({ active }: { active: boolean }) {
  const { open, toast } = useUi.getState();
  const target = useCrew((s) => s.target);
  const name = useCrew((s) => targetName(s.target, s));
  const last = useShots((s) => s.shots[0]);
  const [mode, setMode] = useState<Mode>('photo');
  const [double, setDouble] = useState(false);
  const pairMode = double && mode === 'photo';
  const { format, insetAt } = useCameraPrefs();
  const wide = useViewportWidth() > useViewportHeight();
  // A film is recorded as the camera gives it.
  const shape = mode === 'video' ? '9:16' : format;
  const aspect = aspectOf(shape, wide);
  const cam = useCamera(active, pairMode);
  const [job, setJob] = useState<Job>(null);
  // Not while something is being taken: the capture comes first.
  const spotted = useSpotted(cam.videoRef, active && cam.phase === 'live' && !cam.held && !cam.demo && !job);
  const [seconds, setSeconds] = useState(0);
  const discRef = useRef<HTMLSpanElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const lastTap = useRef({ at: 0, x: 0, y: 0 });
  const silentTold = useRef(false);

  const failed = cam.phase !== 'live' && cam.phase !== 'starting' ? cam.phase : null;

  useEffect(() => {
    void loadSamples();
    // v2 is Romanian only; a phone that had the old app may still remember English.
    useSession.getState().setLang('ro');
  }, []);

  // The microphone is asked for when Video is chosen, not in the middle of a recording.
  useEffect(() => {
    if (mode !== 'video' || !active || failed) return;
    void cam.warmMic().then((ok) => {
      if (ok || silentTold.current || cam.demo) return;
      silentTold.current = true;
      toast('Filmezi fără sunet. Nibi nu are acces la microfon.');
    });
    return cam.dropMic;
  }, [mode, active, failed, cam.demo]);

  useEffect(() => {
    if (job !== 'clip') return;
    setSeconds(0);
    const tick = setInterval(() => setSeconds((s) => s + 1), 1000);
    const end = setTimeout(cam.stopClip, CLIP_MS);
    return () => {
      clearInterval(tick);
      clearTimeout(end);
    };
  }, [job]);

  const feedback = () => {
    haptic('medium');
    if (ringRef.current) void animate(ringRef.current, { scale: [1, 0.9, 1] }, { duration: 0.3 });
    if (discRef.current) void animate(discRef.current, { scale: [1, 0.86, 1] }, { duration: 0.24 });
    if (flashRef.current) void animate(flashRef.current, { opacity: [0.5, 0] }, { duration: 0.2, ease: 'easeOut' });
  };

  const keep = async (media: Shot['media'], w: number, h: number, main: Blob, inset?: Blob) => {
    const me = useGuest.getState().me;
    const shot: Shot = {
      id: uuid(),
      authorId: me.id,
      authorName: me.name,
      takenAt: Date.now(),
      media,
      w,
      h,
      double: !!inset,
      ...(inset ? { insetAt: useCameraPrefs.getState().insetAt } : null),
      target: useCrew.getState().target,
      zoneId: currentZoneId(),
    };
    await useShots.getState().add(shot, main, inset);
    haptic('success');
    open({ kind: 'review', shotId: shot.id });
  };

  const shoot = async () => {
    if (job === 'clip') {
      haptic('medium');
      cam.stopClip();
      return;
    }
    // Held: the picture on screen is an old frame, there is nothing to take yet.
    if (job || cam.phase !== 'live' || cam.held) return;
    try {
      if (mode === 'video') {
        haptic('medium');
        setJob('mic');
        await cam.warmMic();
        const clip = cam.startClip();
        setJob('clip');
        const done = await clip;
        if (done) await keep('video', done.w, done.h, done.blob);
        else {
          const ui = useUi.getState();
          if (ui.face === 'camera' && !ui.overlays.length) toast('Filmarea nu a ieșit. Mai încearcă.', 'warn');
          cam.retry();
        }
        return;
      }
      feedback();
      if (pairMode) {
        // Both live: one moment. Taking turns: the phone has to be held still.
        setJob(cam.dual ? 'photo' : 'pair');
        const two = await cam.pair(aspect);
        if (!two) return;
        const inset = two.inset ? await two.inset.blob : undefined;
        if (!inset) toast('A doua cameră nu a pornit. Am păstrat prima poză.', 'warn');
        await keep('photo', two.main.w, two.main.h, await two.main.blob, inset);
        return;
      }
      setJob('photo');
      const still = cam.photo(aspect);
      if (still) await keep('photo', still.w, still.h, await still.blob);
    } catch (err) {
      console.error('[nibi] capture', err);
      toast('Poza nu s-a salvat. Mai încearcă.', 'error');
      cam.retry();
    } finally {
      setJob(null);
    }
  };

  const recording = job === 'clip';
  const quiet = recording || job === 'pair';

  return (
    <div className="cm" aria-label="Cameră">
      <div
        className={cx('fr fr--taken', shape === '9:16' && 'is-tall', mode === 'video' && 'is-film')}
        style={{ '--ar': aspect } as CSSProperties}
      >
        <div className="fr__pic">
          <div
            className={cx('cm-view', cam.facing === 'user' && 'is-mirrored')}
            onPointerUp={(e) => {
              const now = performance.now();
              const { at, x, y } = lastTap.current;
              const near = Math.hypot(e.clientX - x, e.clientY - y) < 48;
              if (near && now - at < DOUBLE_TAP_MS && !job && !failed) {
                lastTap.current.at = 0;
                haptic('selection');
                cam.flip();
              } else lastTap.current = { at: now, x: e.clientX, y: e.clientY };
            }}
          >
            <video ref={cam.videoRef} poster={BLANK_POSTER} playsInline muted autoPlay aria-hidden="true" />
            {cam.demo ? <canvas ref={cam.demoRef} data-demo="" aria-hidden="true" /> : null}
          </div>
          <canvas ref={cam.curtainRef} className={cx('cm-curtain', cam.held && !failed && 'is-down')} aria-hidden="true" />
          <div ref={flashRef} className="cm-flash" aria-hidden="true" />
        </div>
        {pairMode && !failed ? (
          <InsetSquare
            className={cx('cm-inset', (cam.dual || cam.pairing) && 'is-live', !cam.alone && !cam.dual && !cam.remembered && 'is-waiting')}
            label="Schimbă camera principală"
            disabled={!!job}
            at={insetAt}
            onPlace={(at) => useCameraPrefs.setState({ insetAt: at })}
            onTap={cam.flip}
          >
            {!cam.alone || cam.dual || cam.remembered ? null : cam.facing === 'user' ? <Image size={34} strokeWidth={1.3} /> : <UserRound size={34} strokeWidth={1.3} />}
            <canvas ref={cam.insetStillRef} className={cx(cam.remembered && 'is-shown')} aria-hidden="true" />
            <video ref={cam.insetVideoRef} className={cx(cam.facing === 'environment' && 'is-mirrored')} poster={BLANK_POSTER} playsInline muted aria-hidden="true" />
            {cam.demo ? <canvas ref={cam.insetDemoRef} className={cx('is-shown', cam.facing === 'environment' && 'is-mirrored')} aria-hidden="true" /> : null}
            {cam.pairing ? <FillRing ms={PAIR_MS} /> : null}
          </InsetSquare>
        ) : null}
      </div>

      {failed ? <CameraProblem phase={failed} onRetry={cam.retry} /> : null}

      <div className={cx('cm-tools', quiet && 'is-away')} inert={quiet} data-chrome="">
        <button type="button" className="cm-tool" aria-label="Setări" onClick={() => open({ kind: 'settings' })}>
          <Settings size={28} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          className={cx('cm-tool', pairMode && 'is-on')}
          aria-label="Poză cu ambele camere"
          aria-pressed={pairMode}
          onClick={() => {
            haptic('selection');
            setDouble(!pairMode);
            setMode('photo');
          }}
        >
          <DoubleCameraIcon />
        </button>
        <button type="button" className="sr-only" onClick={cam.flip}>
          Schimbă camera față cu spate
        </button>
      </div>

      <div className="cm-deck" data-chrome="">
        <div className="cm-deck__mode">
          {recording ? (
            <p className="cm-clock t-num" role="timer">
              0:{String(Math.min(seconds, 15)).padStart(2, '0')}
            </p>
          ) : job === 'pair' ? (
            <p className="cm-clock" role="status">
              Nu mișca
            </p>
          ) : failed ? null : (
            <ModeSwitch mode={mode} onChange={(m) => !job && setMode(m)} />
          )}
        </div>

        <Tile className={cx(quiet && 'is-away')} label={name} aria={`Pentru: ${name}`} onPress={() => open({ kind: 'target' })}>
          <TargetArt target={target} />
        </Tile>

        {failed ? (
          <span className="cm-shutter" />
        ) : (
          <motion.button
            type="button"
            className={cx('cm-shutter', recording && 'is-recording')}
            aria-label={recording ? 'Oprește filmarea' : mode === 'video' ? 'Filmează' : pairMode ? 'Fă poză cu ambele camere' : 'Fă poză'}
            whileTap={{ scale: 0.97 }}
            transition={spring}
            onClick={() => void shoot()}
          >
            <span ref={ringRef} className="cm-shutter__ring" />
            <span ref={discRef} className="cm-shutter__disc">
              <motion.span className="cm-shutter__round" initial={false} animate={{ scale: recording ? 0.3 : 1, opacity: recording ? 0 : 1 }} />
              <motion.span className="cm-shutter__stop" initial={false} animate={{ scale: recording ? 1 : 1.6, opacity: recording ? 1 : 0 }} />
            </span>
            {recording ? <FillRing ms={CLIP_MS} /> : null}
          </motion.button>
        )}

        <Tile className={cx(quiet && 'is-away')} label="Albume" aria="Albume" onPress={() => open({ kind: 'albums' })}>
          {last ? <ShotImage key={last.id} shot={last} eager /> : <Images size={26} strokeWidth={1.5} />}
        </Tile>
      </div>

      <AnimatePresence>{spotted.code ? <SpottedCard key={spotted.code} code={spotted.code} onDismiss={spotted.dismiss} /> : null}</AnimatePresence>
    </div>
  );
}

function Tile({ label, aria, className, onPress, children }: { label: string; aria: string; className?: string; onPress(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      className={cx('cm-tile', className)}
      aria-label={aria}
      onClick={() => {
        haptic('light');
        onPress();
      }}
    >
      <span className="cm-tile__art squircle">{children}</span>
      <span className="cm-tile__label truncate">{label}</span>
    </button>
  );
}

/** Who the next photo goes to. A new choice pops in over the old one. */
function TargetArt({ target }: { target: Target }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      <motion.span
        key={targetKey(target)}
        className="cm-tile__who"
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.15 }}
        transition={reduced ? reducedTween : spring}
      >
        <TargetBadge target={target} />
      </motion.span>
    </AnimatePresence>
  );
}

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange(mode: Mode): void }) {
  return (
    <div className="cm-mode" role="radiogroup" aria-label="Foto sau video">
      <motion.span className="cm-mode__thumb" initial={false} animate={{ x: mode === 'photo' ? 0 : '100%' }} transition={spring} aria-hidden="true" />
      {(['photo', 'video'] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          className={cx('cm-mode__item', mode === m && 'is-on')}
          onClick={() => {
            if (mode === m) return;
            haptic('selection');
            onChange(m);
          }}
        >
          {m === 'photo' ? 'Foto' : 'Video'}
        </button>
      ))}
    </div>
  );
}

/** A pink ring that closes once. Two halves that only rotate, so it costs nothing to draw. */
function FillRing({ ms }: { ms: number }) {
  return (
    <span className="cm-fill" style={{ '--ms': `${ms}ms` } as React.CSSProperties} aria-hidden="true">
      <span className="cm-fill__right">
        <i />
      </span>
      <span className="cm-fill__left">
        <i />
      </span>
    </span>
  );
}

const PROBLEMS: Record<Exclude<CameraPhase, 'live' | 'starting'>, { title: string; body: string }> = {
  denied: {
    title: 'Nibi nu are acces la cameră',
    body: 'Apasă mai jos și alege „Permite”. Dacă nu apare întrebarea, pornește Camera din setările telefonului, la aplicația Nibi.',
  },
  no_camera: { title: 'Nu găsesc nicio cameră', body: 'Poți vedea în continuare albumele și harta.' },
  insecure: { title: 'Camera nu merge pe această pagină', body: 'Deschide Nibi din aplicație.' },
  busy: { title: 'Camera e folosită de altă aplicație', body: 'Închide cealaltă aplicație, apoi încearcă din nou.' },
  unknown: { title: 'Camera nu a pornit', body: 'Încearcă din nou. Dacă nu merge, repornește aplicația.' },
};

function CameraProblem({ phase, onRetry }: { phase: Exclude<CameraPhase, 'live' | 'starting'>; onRetry(): void }) {
  const { title, body } = PROBLEMS[phase];
  return (
    <div className="cm-problem" role="alert" data-chrome="">
      <h1 className="t-title">{title}</h1>
      <p className="t-callout t-2">{body}</p>
      <Button size="lg" onClick={onRetry}>
        {phase === 'denied' ? 'Permite camera' : 'Încearcă din nou'}
      </Button>
    </div>
  );
}
