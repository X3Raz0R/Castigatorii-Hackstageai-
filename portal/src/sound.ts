/** Synthesised sounds, no files. Silent until the first key or click, as browsers require. */
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

export function unlockSound(): void {
  if (!ctx) {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

interface Sweep {
  from: number;
  peak: number;
  to: number;
  seconds: number;
  gain: number;
  q?: number;
  delay?: number;
}

function air({ from, peak, to, seconds, gain, q = 1.2, delay = 0 }: Sweep): void {
  if (!ctx || !noise || ctx.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = q;
  band.frequency.setValueAtTime(from, t);
  band.frequency.exponentialRampToValueAtTime(peak, t + seconds * 0.45);
  band.frequency.exponentialRampToValueAtTime(to, t + seconds);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + seconds * 0.4);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  src.connect(band).connect(amp).connect(ctx.destination);
  src.start(t, Math.random() * 0.5);
  src.stop(t + seconds);
}

function tone(from: number, to: number, seconds: number, gain: number, delay = 0, type: OscillatorType = 'sine'): void {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds * 0.7);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(gain, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + seconds);
}

export const sound = {
  whoosh: (speed: number) => air({ from: 260, peak: 1300 + speed * 1400, to: 420, seconds: 0.62 - speed * 0.16, gain: 0.55 }),
  thud: (speed: number) => {
    tone(130, 42, 0.5, 0.75 + speed * 0.2);
    air({ from: 500, peak: 320, to: 90, seconds: 0.22, gain: 0.5, q: 0.7 });
  },
  count: () => tone(660, 620, 0.11, 0.3, 0, 'triangle'),
  shuffle: () => air({ from: 900, peak: 2200, to: 700, seconds: 1.1, gain: 0.07, q: 0.6 }),
  putt: (power: number) => {
    tone(520, 240, 0.09, 0.35 + power * 0.3, 0, 'triangle');
    air({ from: 2400, peak: 1800, to: 900, seconds: 0.06, gain: 0.3 });
  },
  cup: () => {
    tone(300, 180, 0.12, 0.4, 0, 'triangle');
    tone(230, 120, 0.16, 0.35, 0.11, 'triangle');
    [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.7, 0.13, 0.32 + i * 0.1, 'triangle'));
  },
};
