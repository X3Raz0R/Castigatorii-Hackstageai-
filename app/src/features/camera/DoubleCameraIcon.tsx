/** Two overlapping cameras, drawn on lucide's 24 grid so it sits beside its icons. */
export function DoubleCameraIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* the one behind, cut where the front one covers it */}
      <path d="M5 14.5H3.6A1.6 1.6 0 0 1 2 12.9V6.6A1.6 1.6 0 0 1 3.6 5h1.8l1.2-1.8h4.2L12 5h1.8a1.6 1.6 0 0 1 1.6 1.6V7" />
      {/* the one in front */}
      <path d="M9.8 19.8h10.6a1.6 1.6 0 0 0 1.6-1.6v-6.4a1.6 1.6 0 0 0-1.6-1.6h-1.7l-1.2-1.7h-4.8l-1.2 1.7H9.8a1.6 1.6 0 0 0-1.6 1.6v6.4a1.6 1.6 0 0 0 1.6 1.6Z" />
      <circle cx="15.1" cy="14.9" r="2.5" />
    </svg>
  );
}
