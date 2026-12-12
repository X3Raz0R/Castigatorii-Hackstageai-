import '@fontsource-variable/inter/wght.css';
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Audio, Composition, continueRender, delayRender, Easing, Img, interpolate, OffthreadVideo, registerRoot, Sequence, spring, staticFile, useCurrentFrame } from 'remotion';
import { BANDS, FIT, GUY, GIRL, ITEMS, PICKS } from './looks';

/* 100 BPM: a beat is 0.6 s, a bar 2.4 s. Every cut sits on a beat. */
const FPS = 24, BEAT = 0.6, BAR = 2.4;
const s = (sec: number) => Math.round(sec * FPS), b = (bar: number) => s(bar * BAR);
const C = { bg: '#0E0B0C', surface: '#1B1618', raised: '#2A2225', text: '#F7F0F2', text2: '#B3A6AA', pink: '#FFA0D1', onPink: '#2B0A1B' };
const FONT = "'Inter Variable', sans-serif";
const out = Easing.bezier(0.16, 1, 0.3, 1), inOut = Easing.bezier(0.7, 0, 0.2, 1), lin = (t: number) => t;
const h = delayRender('font');
Promise.all([500, 650, 800, 900].map((w) => document.fonts.load(`${w} 40px "Inter Variable"`, 'aăâîșțA'))).then(() => continueRender(h));
const seg = (f: number, a: number, z: number, e: (t: number) => number = out) => interpolate(f, [a * FPS, z * FPS], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e });
const pop = (f: number, at: number, damping = 18, stiffness = 190) => spring({ frame: f - at * FPS, fps: FPS, config: { damping, stiffness } });
const mix = (a: number, z: number, t: number) => a + (z - a) * t;
const pic = (n: string) => staticFile(`i/${n}.jpg`);

function Title({ children, at = 0.1, until = 99, size = 92, style }: { children: ReactNode; at?: number; until?: number; size?: number; style?: CSSProperties }) {
  const f = useCurrentFrame(), t = seg(f, at, at + 0.5), o = seg(f, until, until + 0.22, inOut);
  return (
    <div style={{ position: 'absolute', left: 110, top: 430, fontFamily: FONT, fontWeight: 680, fontSize: size, lineHeight: 1.04, letterSpacing: '-0.038em', color: C.text, whiteSpace: 'pre-line', overflow: 'hidden', padding: '6px 10px 14px 0', ...style }}>
      <div style={{ transform: `translateY(${(1 - t) * 135 - o * 135}%)` }}>{children}</div>
    </div>
  );
}

/** The steel ring of the real portal, its hole empty; whatever is inside is clipped to the glass. */
const HOLE = 0.797;
function Ring({ cx, cy, r, children, turn = 0, glow = 0, tint = '255,130,195', back = '#060405', light = 1 }: { cx: number; cy: number; r: number; children?: ReactNode; turn?: number; glow?: number; tint?: string; back?: string; light?: number }) {
  const q = r * (HOLE + 0.006);
  return (
    <>
      {glow > 0 ? <div style={{ position: 'absolute', left: cx - r * 1.9, top: cy - r * 1.9, width: r * 3.8, height: r * 3.8, background: `radial-gradient(circle, rgba(${tint},${0.2 * glow}) 34%, rgba(${tint},0) 68%)` }} /> : null}
      <div style={{ position: 'absolute', left: cx - q, top: cy - q, width: 2 * q, height: 2 * q, borderRadius: '50%', overflow: 'hidden', background: back }}>
        {children}
        <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `${r * 0.034}px solid rgb(255,${mix(120, 214, light)},${mix(150, 236, light)})`, opacity: light, boxShadow: `inset 0 0 ${r * 0.16}px rgba(255,110,190,${0.75 * light}), inset 0 0 ${r * 0.03}px rgba(255,150,210,1)` }} />
      </div>
      <Img src={staticFile('ring.png')} style={{ position: 'absolute', left: cx - r, top: cy - r, width: 2 * r, height: 2 * r, transform: `rotate(${turn}deg)` }} />
    </>
  );
}

/** A square picture of someone, laid so the whole body stands inside the glass. */
const Person = ({ n, x = 0, style }: { n: string; x?: number; style?: CSSProperties }) => {
  const k = FIT[n] ?? { z: 1, x: 0, y: 0 };
  return <Img src={pic(n)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', transform: `translate(${x + k.x * 100}%, ${k.y * 100}%) scale(${k.z})`, ...style }} />;
};

/** Three reels, like a slot machine: top, trousers, shoes. Each shows its own outfit and rolls sideways to the next. */
export interface Reel { at: number; n: string }
function Reels({ t, reels, d = 0.2 }: { t: number; reels: [Reel[], Reel[], Reel[]]; d?: number }) {
  return (
    <>
      {reels.map((list, i) => {
        let k = 0;
        while (k + 1 < list.length && list[k + 1]!.at <= t) k++;
        const cur = list[k]!, prev = list[Math.max(0, k - 1)]!, p = k === 0 ? 1 : interpolate(t, [cur.at, cur.at + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.2, 0.9, 0.25, 1) });
        const dir = (i + k) % 2 ? 1 : -1, blur = p > 0 && p < 1 ? Math.sin(p * Math.PI) * 16 : 0;
        return (
          <div key={i} style={{ position: 'absolute', inset: 0, clipPath: `inset(${BANDS[i]! * 100}% 0 ${(1 - BANDS[i + 1]!) * 100}% 0)`, filter: blur > 1 ? `url(#smear${Math.round(blur / 4)})` : undefined }}>
            {p < 1 ? <Person n={prev.n} x={-dir * p * 100} /> : null}
            <Person n={cur.n} x={dir * (1 - p) * 100} />
          </div>
        );
      })}
      <svg width="0" height="0" style={{ position: 'absolute' }}>{[1, 2, 3, 4].map((k) => <filter key={k} id={`smear${k}`} x="-20%" width="140%"><feGaussianBlur stdDeviation={`${k * 11} 0`} /></filter>)}</svg>
    </>
  );
}

/** The current pieces, as small round products that ride the rim. */
function Dial({ cx, cy, r, t, list }: { cx: number; cy: number; r: number; t: number; list: { at: number; n: string }[] }) {
  let k = 0;
  while (k + 1 < list.length && list[k + 1]!.at <= t) k++;
  const p = interpolate(t, [list[k]!.at, list[k]!.at + 0.26], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: out });
  const pos = mix(Number(list[Math.max(0, k - 1)]!.n), Number(list[k]!.n), p), gone = interpolate(t, [4.55, 4.8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: inOut });
  return (
    <>
      {ITEMS.map((it, i) => {
        let d = i - (pos % ITEMS.length);
        d = ((d + ITEMS.length * 1.5) % ITEMS.length) - ITEMS.length / 2;
        const a = ((180 - d * 25) * Math.PI) / 180, near = Math.max(0, 1 - Math.abs(d)), size = mix(122, 206, near), o = Math.max(0, 1 - Math.max(0, Math.abs(d) - 1.6) / 0.9) * (1 - gone);
        const R = r * mix(1.2, 0.95, gone), x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
        return o <= 0 ? null : (
          <div key={it} style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: '50%', opacity: o, overflow: 'hidden', background: '#EFEBEA', boxShadow: near > 0.5 ? `0 0 0 ${5 * near}px ${C.pink}, 0 18px 50px rgba(0,0,0,.55)` : '0 12px 34px rgba(0,0,0,.5)' }}>
            <Img src={staticFile(`i/${it}.png`)} style={{ position: 'absolute', inset: '11%', width: '78%', height: '78%', objectFit: 'contain' }} />
          </div>
        );
      })}
    </>
  );
}

const Studio = ({ children, warm = 0 }: { children: ReactNode; warm?: number }) => (
  <AbsoluteFill style={{ background: `radial-gradient(120% 90% at 66% 46%, rgba(${mix(42, 70, warm)},${mix(34, 36, warm)},${mix(37, 52, warm)},1), ${C.bg} 68%)` }}>{children}</AbsoluteFill>
);

/* 0-1: the question, over the ring waking up */
function Wake() {
  const f = useCurrentFrame(), t = seg(f, 0.1, 2.0, inOut), q = seg(f, 0, 4.8, lin), z = mix(1.16, 1.02, q), on = seg(f, 1.5, 2.3);
  const r = 470, cx = 1267, deg = t * 380;
  return (
    <Studio warm={0.6 * on}>
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '66% 50%' }}>
        <div style={{ position: 'absolute', left: cx - r, top: 540 - r, width: 2 * r, height: 2 * r, borderRadius: '50%', overflow: 'hidden', WebkitMaskImage: `conic-gradient(from 200deg, #000 ${Math.max(0, deg - 24)}deg, transparent ${deg}deg)` }}>
          <div style={{ position: 'absolute', inset: 0, transform: `translate(${r - cx}px, ${r - 540}px)`, width: 1920, height: 1080 }}><Ring cx={cx} cy={540} r={r} turn={mix(-50, 0, t)} light={1} /></div>
        </div>
        <div style={{ position: 'absolute', left: cx - r * 1.9, top: 540 - r * 1.9, width: r * 3.8, height: r * 3.8, opacity: on, background: 'radial-gradient(circle, rgba(255,130,195,.2) 34%, rgba(255,130,195,0) 68%)' }} />
      </AbsoluteFill>
      <Title at={0.4} until={2.1} size={112}>{'Ce porți\ndiseară?'}</Title>
    </Studio>
  );
}

/** A still with life in it: slow push, light parallax from a moving crop. */
const Push = ({ n, from = 1.02, to = 1.12, origin = '60% 45%', len = 2.4, video }: { n: string; from?: number; to?: number; origin?: string; len?: number; video?: string }) => {
  const f = useCurrentFrame(), z = mix(from, to, seg(f, 0, len, lin));
  const st: CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${z})`, transformOrigin: origin };
  return video ? <OffthreadVideo src={staticFile(`v/${video}.mp4`)} muted style={st} /> : <Img src={pic(n)} style={st} />;
};
/** Starts on the bag, ends on everyone. */
function Back({ video }: { video: boolean }) {
  const f = useCurrentFrame(), z = mix(2.15, 1, seg(f, 1.7, 3.1, Easing.bezier(0.65, 0, 0.15, 1))) + 0.05 * seg(f, 0, 1.8, lin) * (1 - seg(f, 1.7, 2.2, lin)) + 0.02 * seg(f, 3, 4.8, lin);
  const st: CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${z})`, transformOrigin: '64% 74%' };
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {video ? <OffthreadVideo src={staticFile('v/gasca.mp4')} muted style={st} /> : <Img src={pic('c-gasca')} style={st} />}
      <Shade a={0.8 * (1 - seg(f, 1.6, 2.1, lin))} />
      <Title at={0.3} until={1.55}>{'Apoi o iei\nde la stand.'}</Title>
    </AbsoluteFill>
  );
}
const Shade = ({ a = 0.72 }: { a?: number }) => <AbsoluteFill style={{ background: `linear-gradient(90deg, rgba(10,7,9,${a}), rgba(10,7,9,0) 56%)` }} />;

/* 2: the ring on the beach comes forward and becomes ours; still in your own clothes */
function Mirror() {
  const f = useCurrentFrame(), m = seg(f, 0, 0.75, Easing.bezier(0.55, 0, 0.1, 1)), dark = seg(f, 0, 0.3, lin);
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${mix(1, 1.25, m)})`, transformOrigin: '48.7% 45%' }}><Push n="c-drum" from={1.08} to={1.08} origin="48.7% 45%" /></div>
      <AbsoluteFill style={{ opacity: dark }}><Studio warm={0.4}>{null}</Studio></AbsoluteFill>
      <Ring cx={mix(935, 1267, m)} cy={mix(488, 540, m)} r={mix(458, 500, m)} glow={0.7 * dark}><Person n="m0" style={{ opacity: seg(f, 0.1, 0.5, inOut) }} /></Ring>
      <Title at={0.55} until={2.0}>{'Portalul\ne o cabină\nde probă.'}</Title>
    </AbsoluteFill>
  );
}

/* 3-5: one change per beat, reel by reel */
function Picker() {
  const f = useCurrentFrame(), t = f / FPS, kick = Math.exp(-((t % BEAT) / 0.13)) * 0.012;
  return (
    <Studio warm={0.5}>
      <AbsoluteFill style={{ transform: `scale(${1 + kick})`, transformOrigin: '66% 50%' }}>
        <Ring cx={1267} cy={540} r={500} turn={Math.floor(t / BEAT + 1e-6) * 14 + 14 * seg(f, Math.floor(t / BEAT + 1e-6) * BEAT, Math.floor(t / BEAT + 1e-6) * BEAT + 0.3)} glow={0.8}><Reels t={t} reels={GUY} /></Ring>
      </AbsoluteFill>
      <Dial cx={1267} cy={540} r={500} t={t} list={PICKS} />
      <Title at={0.05} until={2.2} style={{ top: 474 }}>{'Alegi sus.'}</Title>
      <Title at={2.45} until={3.4} style={{ top: 474 }}>{'Alegi jos.'}</Title>
      <Title at={3.65} until={4.6} style={{ top: 474 }}>{'Și totul.'}</Title>
      <Title at={4.85} size={112} style={{ top: 412 }}>{'Te vezi\npe loc.'}</Title>
    </Studio>
  );
}

/* 6-7: two portals, twice as fast, then one outfit together */
function Double() {
  const f = useCurrentFrame(), t = f / FPS, a = pop(f, 0, 20, 160), together = seg(f, 3.9, 4.3, inOut);
  return (
    <Studio warm={0.9}>
      <Ring cx={mix(1267, 520, a)} cy={540} r={mix(500, 400, a)} glow={0.7}><Reels t={t} reels={GIRL.left} d={0.13} /></Ring>
      <Ring cx={mix(2500, 1400, a)} cy={540} r={400} glow={0.7}><Reels t={t} reels={GIRL.right} d={0.13} /></Ring>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 484, textAlign: 'center', fontFamily: FONT, fontWeight: 900, fontSize: 110, color: C.pink, transform: `scale(${mix(0, 1, pop(f, 0.6))}) rotate(${mix(0, 90, together)}deg)` }}>+</div>
    </Studio>
  );
}

/* 8: that one. The clothes step out of the glass */
function Choice({ look }: { look: string }) {
  const f = useCurrentFrame(), e = seg(f, 0.5, 1.15), fly = seg(f, 1.75, 2.35, Easing.bezier(0.6, 0, 0.3, 1));
  const P: [string, number, number, number, number][] = [['p-hanorac', -600, -215, 400, -8], ['p-cargo', -650, 250, 340, 7], ['p-bocanci', 630, 235, 370, -6], ['p-sapca', 590, -240, 310, 9]];
  return (
    <Studio warm={1}>
      <Ring cx={960} cy={540} r={mix(540, 430, e)} glow={1}><Person n={look} /></Ring>
      {P.map(([n, x, y, w, r], i) => {
        const q = pop(f, 0.5 + i * 0.07, 15, 150), g = fly;
        return (
          <div key={n} style={{ position: 'absolute', left: 960 - w / 2, top: 540 - w / 2, width: w, height: w, borderRadius: '50%', background: '#EFEBEA', boxShadow: `0 0 0 6px ${C.pink}, 0 40px 80px rgba(0,0,0,.55)`, opacity: Math.min(1, q * 3) * (1 - seg(f, 2.24, 2.4, lin)), transform: `translate(${mix(x * q, 0, g)}px, ${mix(y * q, 0, g)}px) rotate(${mix(r * q, 0, g)}deg) scale(${mix(0.2 + 0.8 * q, 0.1, g)})` }}>
            <Img src={staticFile(`i/${n}.png`)} style={{ position: 'absolute', inset: '13%', width: '74%', height: '74%', objectFit: 'contain' }} />
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 452, textAlign: 'center', opacity: (1 - seg(f, 0.42, 0.56, lin)) }}>
        <span style={{ fontFamily: FONT, fontWeight: 850, fontSize: 150, letterSpacing: '-.05em', color: C.text, display: 'inline-block', transform: `scale(${mix(1.7, 1, pop(f, 0, 20, 400))})`, textShadow: '0 10px 60px rgba(0,0,0,.7)' }}>Ăsta.</span></div>
    </Studio>
  );
}

/* 9: it waits in your phone */
function Saved() {
  const f = useCurrentFrame(), u = pop(f, 0, 20, 150);
  const W = 560, H = (W * 2340) / 1080;
  return (
    <Studio>
      <div style={{ position: 'absolute', left: 1267 - W / 2 - 12, top: mix(1150, 92, u) - 60 * seg(f, 0.4, 2.4, lin), width: W + 24, height: H + 24, borderRadius: 92, background: '#050405', boxShadow: 'inset 0 0 0 2px rgba(247,240,242,.3), 0 60px 130px rgba(0,0,0,.65)', transform: `rotate(${mix(9, 2.5, u)}deg)` }}>
        <Img src={staticFile('i/ecran-salvat.png')} style={{ position: 'absolute', left: 12, top: 12, width: W, height: H, borderRadius: 80 }} />
      </div>
      <Title at={0.25} until={2.05}>{'Ținuta pleacă\ncu tine.'}</Title>
    </Studio>
  );
}

function Lockup() {
  const f = useCurrentFrame(), t = seg(f, 0, 0.8);
  return (
    <Studio>
      <AbsoluteFill style={{ opacity: 1 - seg(f, 3.4, 4.0, inOut) }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 300, textAlign: 'center', fontFamily: FONT, fontWeight: 900, fontSize: 168, letterSpacing: `${mix(0.14, -0.035, t)}em`, color: C.text, opacity: t }}>VAGABOND</div>
        <svg viewBox="0 0 152 72" fill="none" style={{ position: 'absolute', left: 860, top: 560, width: 200, opacity: seg(f, 0.5, 1) }}>
          <g stroke={C.text} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round"><path d="M8 64V48a16 16 0 0 1 32 0v16" /><path d="M62 36v28" /><path d="M84 8v40" /><circle cx="100" cy="48" r="16" /><path d="M138 36v28" /></g>
          <circle cx="62" cy="15" r={6.5 * pop(f, 0.7, 13, 220)} fill={C.pink} /><circle cx="138" cy="15" r={6.5 * pop(f, 0.85, 13, 220)} fill={C.pink} />
        </svg>
        <Title at={0.9} size={50} style={{ left: 0, right: 0, top: 740, textAlign: 'center', padding: '4px 0 12px' }}>Intri cum ești. Ieși cum vrei.</Title>
        <div style={{ position: 'absolute', bottom: 46, left: 0, right: 0, textAlign: 'center', fontFamily: FONT, fontSize: 20, color: C.text2, opacity: seg(f, 1.4, 2) }}>Concept. Oamenii și hainele sunt generate cu AI (Nano Banana), nu sunt produse Vagabond reale.</div>
      </AbsoluteFill>
    </Studio>
  );
}

/** Round wipe out of the portal's centre: the next scene arrives through the ring. */
function Iris({ children, x = 1267, y = 540, d = 0.42 }: { children: ReactNode; x?: number; y?: number; d?: number }) {
  const f = useCurrentFrame(), t = seg(f, 0, d, Easing.bezier(0.5, 0, 0.1, 1)), r = t * 1650;
  return (
    <>
      <AbsoluteFill style={{ clipPath: t < 1 ? `circle(${r}px at ${x}px ${y}px)` : undefined }}>{children}</AbsoluteFill>
      {t < 1 ? <Img src={staticFile('ring.png')} style={{ position: 'absolute', left: x - r / HOLE, top: y - r / HOLE, width: (2 * r) / HOLE, height: (2 * r) / HOLE }} /> : null}
    </>
  );
}
const Cut = ({ at, len, children, name }: { at: number; len: number; children: ReactNode; name: string }) => <Sequence name={name} from={b(at)} durationInFrames={b(at + len) - b(at)}>{children}</Sequence>;

function Film({ videos = true }: { videos?: boolean }) {
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Cut name="intrebarea" at={0} len={1.2}><Wake /></Cut>
      <Cut name="drumul" at={1} len={1}><Iris><Push n="c-drum" from={1.0} to={1.08} origin="48.7% 45%" /></Iris></Cut>
      <Cut name="oglinda" at={2} len={1}><Mirror /></Cut>
      <Cut name="alegi" at={3} len={3}><Picker /></Cut>
      <Cut name="doi" at={6} len={2}><Double /></Cut>
      <Cut name="asta" at={8} len={1}><Choice look="m1" /></Cut>
      <Cut name="telefon" at={9} len={1}><Saved /></Cut>
      <Cut name="pe bune" at={10} len={2}><Iris><Back video={videos} /></Iris></Cut>
      <Cut name="final" at={12} len={1.7}><Iris x={960}><Lockup /></Iris></Cut>
      <Audio src={staticFile('music.wav')} volume={0.95} />
    </AbsoluteFill>
  );
}
registerRoot(() => (
  <>
    <Composition id="Vagabond" component={Film} width={1920} height={1080} fps={FPS} durationInFrames={b(13.7)} defaultProps={{ videos: true }} />
    <Composition id="Draft" component={Film} width={1920} height={1080} fps={FPS} durationInFrames={b(13.7)} defaultProps={{ videos: false }} />
  </>
));
