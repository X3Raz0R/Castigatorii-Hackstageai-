import '@fontsource-variable/inter/wght.css';
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Composition, continueRender, delayRender, Img, registerRoot, staticFile } from 'remotion';
import { FIT } from './looks';

/* App screens for the Vagabond portal, 1080 x 2340, with the app's own tokens (3 px = 1 pt). */
const C = { bg: '#0E0B0C', s1: '#1B1618', s2: '#2A2225', text: '#F7F0F2', t2: '#B3A6AA', pink: '#FFA0D1', on: '#2B0A1B', line: 'rgba(247,240,242,.1)' };
const F = "'Inter Variable', sans-serif", p = (n: number) => n * 3;
const h = delayRender('font'); Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 40px "Inter Variable"`, 'aăâîșțA'))).then(() => continueRender(h));
const T = ({ s = 17, w = 400, c = C.text, children, style }: { s?: number; w?: number; c?: string; children: ReactNode; style?: CSSProperties }) => <div style={{ fontFamily: F, fontSize: p(s), fontWeight: w, color: c, letterSpacing: s >= 21 ? '-.025em' : '-.005em', lineHeight: 1.25, ...style }}>{children}</div>;
const Btn = ({ children, kind = 'pink', style }: { children: ReactNode; kind?: 'pink' | 'dark'; style?: CSSProperties }) => <div style={{ height: p(54), borderRadius: p(27), display: 'flex', alignItems: 'center', justifyContent: 'center', background: kind === 'pink' ? C.pink : C.s2, fontFamily: F, fontSize: p(17), fontWeight: 650, color: kind === 'pink' ? C.on : C.text, ...style }}>{children}</div>;
const X = () => <div style={{ position: 'absolute', right: p(21), top: p(54), width: p(34), height: p(34), borderRadius: p(17), background: C.s2, display: 'grid', placeItems: 'center' }}><svg width={p(14)} height={p(14)} viewBox="0 0 14 14" stroke={C.text} strokeWidth="1.8" strokeLinecap="round"><path d="M2 2l10 10M12 2L2 12" /></svg></div>;
const Ring = ({ n, d, style }: { n: string; d: number; style?: CSSProperties }) => {
  const i = d * 0.797, k = FIT[n] ?? { z: 1, x: 0, y: 0 };
  return <div style={{ position: 'relative', width: d, height: d, margin: '0 auto', ...style }}><div style={{ position: 'absolute', left: (d - i) / 2 - 2, top: (d - i) / 2 - 2, width: i + 4, height: i + 4, borderRadius: '50%', overflow: 'hidden' }}><Img src={staticFile(`i/${n}.jpg`)} style={{ width: '100%', height: '100%', transform: `translate(${k.x * 100}%, ${k.y * 100}%) scale(${k.z})` }} /><div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `${d * 0.017}px solid #FFD6EC`, boxShadow: `inset 0 0 ${d * 0.08}px rgba(255,110,190,.7)` }} /></div><Img src={staticFile('ring.png')} style={{ position: 'absolute', inset: 0, width: '100%' }} /></div>;
};
const Item = ({ n, on = false, d = 78 }: { n: string; on?: boolean; d?: number }) => <div style={{ width: p(d), height: p(d), borderRadius: p(d / 2), background: '#EFEBEA', display: 'grid', placeItems: 'center', flex: 'none', boxShadow: on ? `0 0 0 ${p(2)}px ${C.bg}, 0 0 0 ${p(5)}px ${C.pink}` : 'none' }}><Img src={staticFile(`i/${n}.png`)} style={{ width: '76%', height: '76%', objectFit: 'contain' }} /></div>;
const Bar = () => <div style={{ position: 'absolute', bottom: p(8), left: '50%', width: p(134), height: p(5), marginLeft: -p(67), borderRadius: 9, background: C.text }} />;
const Page = ({ children }: { children: ReactNode }) => <AbsoluteFill style={{ background: C.bg }}>{children}<Bar /></AbsoluteFill>;

const Portal = () => (
  <Page>
    <X />
    <div style={{ padding: `${p(54)}px ${p(21)}px 0` }}>
      <T s={28} w={700}>Portal Vagabond</T>
      <T s={13} c={C.t2} style={{ marginTop: p(4) }}>3 min pe jos, 190 m (simulat)</T>
      <Ring n="m2" d={p(312)} style={{ marginTop: p(26) }} />
      <div style={{ display: 'flex', gap: p(13), marginTop: p(26) }}><Btn kind="dark" style={{ flex: 1 }}>Vezi live</Btn><Btn kind="dark" style={{ flex: 1 }}>Alege ținuta</Btn></div>
      <T s={17} w={650} style={{ marginTop: p(26) }}>Cabină de probă</T>
      <T s={17} c={C.t2} style={{ marginTop: p(5), lineHeight: 1.4 }}>Te așezi în fața portalului și te vezi îmbrăcat. Ridici mâna ca să schimbi haina.</T>
    </div>
    <div style={{ position: 'absolute', left: p(21), right: p(21), bottom: p(38) }}><Btn>Du-mă acolo</Btn></div>
  </Page>
);
const ROWS: [string, string, [string, boolean][]][] = [['Sus', 'Hanorac', [['p-hanorac', true], ['p-bomber', false], ['p-tricou', false], ['p-vesta', false]]], ['Jos și încălțări', 'Pantaloni cargo, bocanci', [['p-cargo', true], ['p-bocanci', true], ['p-sapca', false], ['p-geanta', false]]]];
const Pick = () => (
  <Page>
    <X />
    <div style={{ padding: `${p(54)}px ${p(21)}px 0` }}>
      <T s={28} w={700}>Alege ținuta</T>
      <Ring n="m1" d={p(300)} style={{ marginTop: p(20) }} />
      {ROWS.map(([t, s, l]) => (
        <div key={t} style={{ marginTop: p(18) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><T s={17} w={650}>{t}</T><T s={13} c={C.t2}>{s}</T></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: p(12) }}>{l.map(([n, on]) => <Item key={n} n={n} on={on} d={74} />)}</div>
        </div>
      ))}
    </div>
    <div style={{ position: 'absolute', left: p(21), right: p(21), bottom: p(38) }}><Btn>Probează în portal</Btn></div>
  </Page>
);
const Saved = () => (
  <Page>
    <X />
    <div style={{ padding: `${p(54)}px ${p(21)}px 0` }}>
      <T s={28} w={700}>Ținuta ta</T>
      <T s={13} c={C.t2} style={{ marginTop: p(4) }}>Din Portal Vagabond, azi</T>
      <div style={{ position: 'relative', marginTop: p(20), height: p(330), borderRadius: p(28), overflow: 'hidden' }}><Img src={staticFile('i/m1.jpg')} style={{ position: 'absolute', height: '118%', left: '50%', top: '-9%', transform: 'translateX(-50%)' }} /></div>
      {[['p-hanorac', 'Hanorac'], ['p-cargo', 'Pantaloni cargo'], ['p-bocanci', 'Bocanci']].map(([n, t], i) => (
        <div key={n} style={{ display: 'flex', alignItems: 'center', gap: p(14), padding: `${p(9)}px 0`, borderTop: i ? `1px solid ${C.line}` : 'none', marginTop: i ? 0 : p(10) }}><Item n={n!} d={46} /><T s={17} w={550} style={{ flex: 1 }}>{t}</T></div>
      ))}
    </div>
    <div style={{ position: 'absolute', left: p(21), right: p(21), bottom: p(38), display: 'flex', gap: p(13) }}><Btn kind="dark" style={{ width: p(120) }}>Trimite</Btn><Btn style={{ flex: 1 }}>Păstrează ținuta</Btn></div>
  </Page>
);
registerRoot(() => <>{([['portal', Portal], ['alege', Pick], ['salvat', Saved]] as const).map(([n, c]) => <Composition key={n} id={n} component={c} width={1080} height={2340} fps={24} durationInFrames={1} />)}</>);
