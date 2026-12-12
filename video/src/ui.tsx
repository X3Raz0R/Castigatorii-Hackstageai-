import { useContext } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Img, staticFile, useCurrentFrame } from 'remotion';
import { C, FONT, ShowText, seg } from './theme';

export const photo = (name: string): string => staticFile(`photos/${name}.jpg`);

export function Photo({ name, style }: { name: string; style?: CSSProperties }) {
  return <Img src={photo(name)} style={{ width: '100%', height: '100%', objectFit: 'cover', ...style }} />;
}

/** Headline in the left column. Lines rise out of a mask; times in seconds. */
export function Title({ lines, from, to, top = 400, size = 92, left = 120 }: {
  lines: string[];
  from: number;
  to?: number;
  top?: number;
  size?: number;
  left?: number;
}) {
  const f = useCurrentFrame();
  const visible = useContext(ShowText);
  const out = to === undefined ? 0 : seg(f, to - 0.35, to);
  if (out === 1 || !visible) return null;
  return (
    <div style={{ position: 'absolute', left, top, opacity: 1 - out }}>
      {lines.map((line, i) => {
        const t = seg(f, from + i * 0.1, from + i * 0.1 + 0.8);
        return (
          <div key={line} style={{ overflow: 'hidden', padding: `${size * 0.2}px ${size * 0.1}px`, margin: `${-size * 0.2}px ${-size * 0.1}px ${-size * 0.14}px` }}>
            <div
              style={{
                font: `600 ${size}px/1.04 ${FONT}`,
                letterSpacing: '-0.035em',
                color: C.text,
                whiteSpace: 'nowrap',
                translate: `0px ${(1 - t) * 140}%`,
              }}
            >
              {line}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The signature: a clean ring with content inside. Used as portal, inset, bubble and corner. */
export function Ring({ cx, cy, r, width = 0, color = C.text, children, style }: {
  cx: number;
  cy: number;
  r: number;
  width?: number;
  color?: string;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: cx - r,
        top: cy - r,
        width: r * 2,
        height: r * 2,
        borderRadius: '50%',
        overflow: 'hidden',
        ...style,
      }}
    >
      {children}
      <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: `inset 0 0 0 ${width}px ${color}` }} />
    </div>
  );
}

/** A portal seen from the front: dark housing, then the bright ring, then the screen. */
export function PortalFront({ cx, cy, r, children }: { cx: number; cy: number; r: number; children?: ReactNode }) {
  const housing = r * 0.075;
  return (
    <>
      <Ring cx={cx} cy={cy} r={r + housing} style={{ background: C.raised }} width={1.5} color={C.hairline} />
      <Ring cx={cx} cy={cy} r={r} width={Math.max(3, r * 0.012)} style={{ background: C.bg }}>
        {children}
      </Ring>
    </>
  );
}

// ───────────────────────────── phone ──────────────────────────────

export const PHONE_W = 390;
export const PHONE_H = 844;

/** A neutral phone body. Children are laid out on a 390 × 844 screen. */
export function Phone({ cx, cy, scale = 1.1, rotate = 0, opacity = 1, children }: {
  cx: number;
  cy: number;
  scale?: number;
  rotate?: number;
  opacity?: number;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: cx - PHONE_W / 2,
        top: cy - PHONE_H / 2,
        width: PHONE_W,
        height: PHONE_H,
        scale: String(scale),
        rotate: `${rotate}deg`,
        opacity,
      }}
    >
      <div style={{ position: 'absolute', inset: -11, borderRadius: 66, background: '#060405', boxShadow: `0 0 0 2px #6d5f64, 0 0 0 5px #2a2225` }} />
      <div style={{ position: 'absolute', inset: 0, borderRadius: 55, overflow: 'hidden', background: C.bg }}>{children}</div>
      <div style={{ position: 'absolute', top: 13, left: '50%', width: 21, height: 21, marginLeft: -10, borderRadius: 11, background: '#060405' }} />
    </div>
  );
}

const ui = (size: number, weight = 600): CSSProperties => ({ font: `${weight} ${size}px/1.2 ${FONT}`, letterSpacing: '-0.015em' });

/** Finger contact point. */
export function Touch({ x, y, t }: { x: number; y: number; t: number }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: x - 27,
        top: y - 27,
        width: 54,
        height: 54,
        borderRadius: 27,
        background: 'rgba(247,240,242,0.42)',
        boxShadow: '0 0 0 1.5px rgba(247,240,242,0.8)',
        opacity: t,
        scale: String(1.5 - t * 0.5),
      }}
    />
  );
}

export interface CameraUiProps {
  view: string;
  inset?: string;
  /** Corner slice content; the corner radius in px. */
  corner?: ReactNode;
  cornerR?: number;
  last?: string;
  /** 0..1 shutter press. */
  press?: number;
  zoom?: number;
  insetT?: number;
}

/** Placeholder of the camera screen, following docs/BRIEF-V2.md §2.1 and the sketch. */
export function CameraUi({ view, inset, corner, cornerR = 109, last, press = 0, zoom = 1, insetT = 1 }: CameraUiProps) {
  return (
    <>
      <div style={{ position: 'absolute', inset: 0, scale: String(zoom) }}>
        <Photo name={view} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 290, background: 'linear-gradient(rgba(14,11,12,0), rgba(14,11,12,0.82))' }} />

      {inset ? (
        <Ring cx={PHONE_W - 76} cy={PHONE_H - 300} r={55 * insetT} width={2}>
          <Photo name={inset} />
        </Ring>
      ) : null}

      <div style={{ position: 'absolute', top: 55, right: 21, width: 44, height: 44, borderRadius: 22, background: 'rgba(27,22,24,0.72)', display: 'grid', placeItems: 'center' }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={C.text} strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h9M18 7h2M4 17h2M11 17h9" />
          <circle cx="15.5" cy="7" r="2.5" />
          <circle cx="8.5" cy="17" r="2.5" />
        </svg>
      </div>
      <div style={{ position: 'absolute', top: 112, right: 21, height: 44, padding: '0 16px', borderRadius: 22, background: C.text, color: C.bg, display: 'grid', placeItems: 'center', ...ui(15) }}>Double</div>

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 152, display: 'flex', justifyContent: 'center', gap: 21, ...ui(15) }}>
        <span style={{ color: C.text }}>Foto</span>
        <span style={{ color: C.text2 }}>Video</span>
      </div>

      <div style={{ position: 'absolute', left: PHONE_W / 2 - 44.5, bottom: 47, width: 89, height: 89, borderRadius: 45, boxShadow: `inset 0 0 0 4px ${C.text}`, scale: String(1 - press * 0.06) }}>
        <div style={{ position: 'absolute', inset: 9, borderRadius: 40, background: C.pink, scale: String(1 - press * 0.12) }} />
      </div>

      <div style={{ position: 'absolute', left: 21, bottom: 55, width: 89, color: C.text, ...ui(13, 400) }}>
        <div style={{ position: 'relative', width: 55, height: 55 }}>
          {['face-2', 'face-1', 'face-5'].map((n, i) => (
            <Ring key={n} cx={[17, 39, 28][i]} cy={[19, 19, 38][i]} r={16} width={1.5} color={C.bg}>
              <Photo name={n} />
            </Ring>
          ))}
        </div>
        <div style={{ marginTop: 5, whiteSpace: 'nowrap' }}>Gașca</div>
      </div>
      <div style={{ position: 'absolute', right: 21, bottom: 77, width: 55, height: 55, borderRadius: 14, overflow: 'hidden', boxShadow: `0 0 0 1.5px ${C.text}`, background: C.raised }}>
        {last ? <Photo name={last} /> : null}
      </div>

      {corner !== undefined ? (
        <Ring cx={0} cy={0} r={cornerR} width={3}>
          {corner}
        </Ring>
      ) : null}
    </>
  );
}

/** After the shot: photo, Trimite, Aruncă pe portal. */
export function ReviewUi({ view, t, press = 0, inset }: { view: string; t: number; press?: number; inset?: string }) {
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.bg, opacity: t }}>
      <div style={{ position: 'absolute', left: 13, right: 13, top: 55, height: 560, borderRadius: 34, overflow: 'hidden' }}>
        <Photo name={view} />
        {inset ? (
          <Ring cx={296} cy={494} r={50} width={2}>
            <Photo name={inset} />
          </Ring>
        ) : null}
      </div>
      <div style={{ position: 'absolute', left: 21, right: 21, top: 644, height: 62, borderRadius: 31, background: C.pink, color: C.onPink, display: 'grid', placeItems: 'center', scale: String(1 - press * 0.03), ...ui(19) }}>
        Aruncă pe portal
      </div>
      <div style={{ position: 'absolute', left: 21, right: 21, top: 719, height: 55, borderRadius: 28, background: C.raised, color: C.text, display: 'grid', placeItems: 'center', ...ui(17) }}>Trimite</div>
    </div>
  );
}
