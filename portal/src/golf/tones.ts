/** The sounds only golf needs, beside sound.ts: the rolling ball, stones, the crater, the end of a game. */
let ctx: AudioContext | null = null;
let rumble: { amp: GainNode; band: BiquadFilterNode } | null = null;

/** Browsers start sound only from a key or a click. */
function unlock(): void {
  if (!ctx) {
    ctx = new AudioContext();
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 300;
    const amp = ctx.createGain();
    amp.gain.value = 0;
    src.connect(band).connect(amp).connect(ctx.destination);
    src.start();
    rumble = { amp, band };
  }
  if (ctx.state === 'suspended') void ctx.resume();
}
if (typeof addEventListener === 'function') for (const e of ['keydown', 'pointerdown']) addEventListener(e, unlock);

function note(from: number, to: number, seconds: number, gain: number, delay = 0, type: OscillatorType = 'triangle'): void {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + seconds);
}

export const tones = {
  /** Every frame: how fast the ball rolls, m/s; 0 is silence. */
  roll(v: number): void {
    if (!ctx || !rumble) return;
    rumble.amp.gain.setTargetAtTime(Math.min(0.16, v * 0.03), ctx.currentTime, 0.05);
    rumble.band.frequency.setTargetAtTime(160 + v * 110, ctx.currentTime, 0.05);
  },
  boing: (v: number) => {
    note(190, 420, 0.22, Math.min(0.4, 0.14 + v * 0.06), 0, 'sine');
    note(520, 260, 0.1, 0.12);
  },
  fall: () => note(620, 70, 0.9, 0.3, 0, 'sine'),
  miss: () => {
    note(330, 320, 0.16, 0.14);
    note(262, 250, 0.3, 0.14, 0.17);
  },
  /** Six rising notes of our own. */
  final: () => [392, 392, 523, 659, 587, 784].forEach((f, i) => note(f, f, i === 5 ? 1.2 : 0.2, 0.16, [0, 0.14, 0.28, 0.46, 0.64, 0.82][i])),
};
