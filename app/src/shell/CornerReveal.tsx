/**
 * The signature transition between the two faces (brief §2.2). Agent B builds it.
 * Both layers stay mounted; the circle clip-path grows from the corner under the finger.
 */
import type { ReactNode } from 'react';
import { useUi } from '@/state/ui';

export interface CornerRevealProps {
  camera: ReactNode;
  map: ReactNode;
}

export function CornerReveal({ camera, map }: CornerRevealProps) {
  const face = useUi((s) => s.face);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', inset: 0 }}>{camera}</div>
      <div style={{ position: 'absolute', inset: 0, clipPath: face === 'map' ? 'none' : 'circle(109px at 0 0)' }}>{map}</div>
      <button
        type="button"
        aria-label={face === 'map' ? 'Înapoi la cameră' : 'Deschide harta'}
        style={{ position: 'absolute', width: 89, height: 89, ...(face === 'map' ? { right: 0, bottom: 0 } : { left: 0, top: 0 }) }}
        onClick={() => useUi.getState().setFace(face === 'map' ? 'camera' : 'map')}
      />
    </div>
  );
}
