import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { create } from 'qrcode';
import { cx } from '@/ui';
import { inWindow, logoWindow, qrPath } from './matrix';
import './qr.css';

export interface QrCodeProps {
  value: string;
  /** Rendered width and height in px, quiet zone included. */
  size: number;
  /** Centre mark, e.g. `<NibiMark />`. Switches to the strongest error correction. */
  logo?: ReactNode;
  /** Share of the width the logo may cover (capped at 0.3). */
  logoFraction?: number;
  /** Light border in modules. Scanners want some; the default suits a white tile. */
  quiet?: number;
  /** Module colour. Keep it dark on a light `bg`: the scanner does not read inverted codes. */
  fg?: string;
  bg?: string;
  /** Accessible name; defaults to the encoded value. */
  label?: string;
  className?: string;
}

interface Built {
  size: number;
  d: string;
  window: ReturnType<typeof logoWindow>;
}

function build(value: string, withLogo: boolean, fraction: number): Built | null {
  try {
    const qr = create(value, { errorCorrectionLevel: withLogo ? 'H' : 'M' });
    const { size, data } = qr.modules;
    const window = withLogo ? logoWindow(size, fraction) : null;
    const d = qrPath(size, (x, y) => data[y * size + x] === 1, {
      radius: 0.42,
      skip: window ? (x, y) => inWindow(x, y, window) : undefined,
    });
    return { size, d, window };
  } catch {
    // Only reachable with a payload too long for a QR code.
    return null;
  }
}

/** A QR code as crisp SVG with rounded modules. Rendered locally — no network. */
export function QrCode({
  value,
  size,
  logo,
  logoFraction = 0.24,
  quiet = 2,
  fg = '#0B0B0F',
  bg = '#FFFFFF',
  label,
  className,
}: QrCodeProps) {
  const hasLogo = logo != null;
  const built = useMemo(() => build(value, hasLogo, logoFraction), [value, hasLogo, logoFraction]);

  if (!built) {
    return (
      <div className={cx('qr-code qr-code--failed', className)} style={{ width: size, height: size, background: bg, color: fg }}>
        <span className="t-footnote selectable">{value}</span>
      </div>
    );
  }

  const total = built.size + quiet * 2;
  const px = size / total;
  const win = built.window;
  return (
    <div className={cx('qr-code', className)} style={{ width: size, height: size }} role="img" aria-label={label ?? value}>
      <svg width={size} height={size} viewBox={`0 0 ${total} ${total}`} shapeRendering="geometricPrecision" aria-hidden="true">
        <rect width={total} height={total} rx={Math.min(3, quiet + 1)} fill={bg} />
        <path d={built.d} transform={`translate(${quiet} ${quiet})`} fill={fg} fillRule="evenodd" />
      </svg>
      {hasLogo && win ? (
        <span
          className="qr-code__logo"
          style={{
            left: (win.from + quiet) * px,
            top: (win.from + quiet) * px,
            width: (win.to - win.from) * px,
            height: (win.to - win.from) * px,
          }}
          aria-hidden="true"
        >
          {logo}
        </span>
      ) : null}
    </div>
  );
}
