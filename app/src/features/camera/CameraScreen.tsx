/** The home screen. Agent A builds it. `active` is false while the map covers it. */
export function CameraScreen({ active }: { active: boolean }) {
  return <div style={{ position: 'absolute', inset: 0, background: 'var(--surface-1)' }} data-active={active} />;
}
