/**
 * Nibi brand marks. Original artwork: a monoline lowercase "nibi" whose two
 * i-dots are two friends — one of them pinging its position.
 * Ember (#FF5A2A) on near-black; the letters take `currentColor`.
 */

export interface WordmarkProps {
  /** Rendered height in px; width follows the 152:72 artboard. */
  height?: number;
  /** Animate the ping ring (splash, onboarding hero). */
  pulse?: boolean;
  title?: string;
  className?: string;
}

const EMBER = '#FF5A2A';

export function NibiWordmark({ height = 32, pulse = false, title = 'Nibi', className }: WordmarkProps) {
  return (
    <svg
      className={className}
      width={(height * 152) / 72}
      height={height}
      viewBox="0 0 152 72"
      fill="none"
      role="img"
      aria-label={title}
    >
      <g stroke="currentColor" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round">
        {/* n */}
        <path d="M8 64V48a16 16 0 0 1 32 0v16" />
        {/* i */}
        <path d="M62 36v28" />
        {/* b */}
        <path d="M84 8v40" />
        <circle cx="100" cy="48" r="16" />
        {/* i */}
        <path d="M138 36v28" />
      </g>
      <circle cx="62" cy="15" r="6.5" fill={EMBER} />
      <circle cx="138" cy="15" r="6.5" fill={EMBER} />
      <circle
        className={pulse ? 'nb-logo-ping' : undefined}
        cx="138"
        cy="15"
        r="11.5"
        stroke={EMBER}
        strokeWidth="2"
        opacity="0.45"
        style={{ transformOrigin: '138px 15px' }}
      />
    </svg>
  );
}

export interface MarkProps {
  size?: number;
  /** Draw the near-black rounded tile behind the glyph (app icon); false = glyph only. */
  tile?: boolean;
  title?: string;
  className?: string;
}

/** Compact mark: the "n" arch with a pinging ember dot. Used where the wordmark is too wide. */
export function NibiMark({ size = 44, tile = true, title = 'Nibi', className }: MarkProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" fill="none" role="img" aria-label={title}>
      {tile ? <rect width="64" height="64" rx="15" fill="#050507" /> : null}
      <path d="M17 49V35a12 12 0 0 1 24 0v14" stroke={tile ? '#F5F5F7' : 'currentColor'} strokeWidth="8" strokeLinecap="round" />
      <circle cx="46" cy="17" r="5" fill={EMBER} />
      <circle cx="46" cy="17" r="9" stroke={EMBER} strokeWidth="1.6" opacity="0.45" />
    </svg>
  );
}
