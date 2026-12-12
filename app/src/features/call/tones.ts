/**
 * Call sounds synthesized with Web Audio — no audio files to ship or fetch.
 *
 *   const stop = startTone('ringtone');   // loops until stop()
 *   playCue('connected');
 *
 * Everything is best effort: with no AudioContext, or one the browser keeps
 * suspended until a gesture, the functions do nothing and never throw.
 */

export type ToneKind = 'ringtone' | 'ringback';
export type CueKind = 'connected' | 'ended';

interface Note {
  /** Seconds from the start of the cycle. */
  at: number;
  dur: number;
  freq: number;
  gain: number;
  /** `pluck` decays like a mallet hit; `hold` is a steady tone with soft edges. */
  shape: 'pluck' | 'hold';
}

interface Pattern {
  notes: Note[];
  /** Seconds between cycle starts. */
  period: number;
}

function arpeggio(start: number, gain: number): Note[] {
  // E major going up: bright enough to cut through a crowd, not a siren.
  return [659.25, 830.61, 987.77, 1318.51].map((freq, i) => ({
    at: start + i * 0.13,
    dur: 0.42,
    freq,
    gain,
    shape: 'pluck' as const,
  }));
}

const PATTERNS: Record<ToneKind, Pattern> = {
  ringtone: { notes: [...arpeggio(0, 0.22), ...arpeggio(0.72, 0.2)], period: 2.6 },
  // The European ringback: 425 Hz, one second on, then silence.
  ringback: { notes: [{ at: 0, dur: 1, freq: 425, gain: 0.07, shape: 'hold' }], period: 4 },
};

const CUES: Record<CueKind, Note[]> = {
  connected: [
    { at: 0, dur: 0.16, freq: 660, gain: 0.12, shape: 'pluck' },
    { at: 0.11, dur: 0.24, freq: 990, gain: 0.12, shape: 'pluck' },
  ],
  ended: [
    { at: 0, dur: 0.18, freq: 520, gain: 0.11, shape: 'pluck' },
    { at: 0.14, dur: 0.3, freq: 390, gain: 0.11, shape: 'pluck' },
  ],
};

let ctx: AudioContext | null = null;
let broken = false;
/** Tones and cues currently sounding; the context sleeps when this is zero. */
let users = 0;
let sleepTimer: ReturnType<typeof setTimeout> | undefined;

function context(): AudioContext | null {
  if (broken) return null;
  if (!ctx) {
    try {
      if (typeof AudioContext === 'undefined') {
        broken = true;
        return null;
      }
      ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      broken = true;
      return null;
    }
  }
  return ctx;
}

/** Runs `fn` once the context is really producing sound; drops it if the browser refuses. */
function whenRunning(audio: AudioContext, fn: () => void): void {
  if (audio.state === 'running') {
    fn();
    return;
  }
  audio.resume().then(
    () => {
      if (audio.state === 'running') fn();
    },
    () => undefined,
  );
}

function hold(): void {
  users += 1;
  if (sleepTimer !== undefined) clearTimeout(sleepTimer);
  sleepTimer = undefined;
}

function release(): void {
  users = Math.max(0, users - 1);
  if (users > 0 || !ctx) return;
  if (sleepTimer !== undefined) clearTimeout(sleepTimer);
  // An idle running AudioContext keeps the audio hardware awake: let the tail ring out, then sleep.
  sleepTimer = setTimeout(() => {
    sleepTimer = undefined;
    if (users === 0 && ctx && ctx.state === 'running') void ctx.suspend().catch(() => undefined);
  }, 1200);
}

function schedule(audio: AudioContext, note: Note, t0: number, live: Set<AudioScheduledSourceNode>): void {
  const start = t0 + note.at;
  const end = start + note.dur;
  const osc = audio.createOscillator();
  const env = audio.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(note.freq, start);
  env.gain.setValueAtTime(0.0001, start);
  if (note.shape === 'pluck') {
    env.gain.exponentialRampToValueAtTime(note.gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
  } else {
    env.gain.linearRampToValueAtTime(note.gain, start + 0.03);
    env.gain.setValueAtTime(note.gain, Math.max(start + 0.03, end - 0.04));
    env.gain.linearRampToValueAtTime(0.0001, end);
  }
  osc.connect(env).connect(audio.destination);
  osc.start(start);
  osc.stop(end + 0.02);
  live.add(osc);
  osc.onended = () => {
    live.delete(osc);
    env.disconnect();
  };
}

/**
 * Loops a tone until the returned function is called. `onCycle` fires at the
 * start of every repetition, sound or not (used for the vibration).
 */
export function startTone(kind: ToneKind, onCycle?: () => void): () => void {
  const pattern = PATTERNS[kind];
  const live = new Set<AudioScheduledSourceNode>();
  let stopped = false;
  let turn = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  hold();

  const cycle = (): void => {
    if (stopped) return;
    turn += 1;
    const mine = turn;
    onCycle?.();
    const audio = context();
    if (audio) {
      whenRunning(audio, () => {
        // A context that was blocked for a while resumes with every waiting cycle
        // at once; only the newest one may play.
        if (stopped || mine !== turn) return;
        const t0 = audio.currentTime + 0.04;
        for (const note of pattern.notes) schedule(audio, note, t0, live);
      });
    }
    timer = setTimeout(cycle, pattern.period * 1000);
  };
  cycle();

  return () => {
    if (stopped) return;
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    for (const node of live) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    }
    live.clear();
    release();
  };
}

/** A short one-off sound: call connected, call ended. */
export function playCue(kind: CueKind): void {
  const audio = context();
  if (!audio) return;
  const notes = CUES[kind];
  const length = Math.max(...notes.map((n) => n.at + n.dur));
  const asked = Date.now();
  hold();
  setTimeout(release, length * 1000 + 300);
  whenRunning(audio, () => {
    // A cue that can only start late would be confusing; skip it.
    if (Date.now() - asked > 600) return;
    const t0 = audio.currentTime + 0.02;
    for (const note of notes) schedule(audio, note, t0, new Set());
  });
}
