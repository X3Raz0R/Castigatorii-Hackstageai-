import { Video } from '@remotion/media';
import { getStaticFiles } from '@remotion/studio';
import { useContext } from 'react';
import type { ReactNode } from 'react';
import { staticFile } from 'remotion';
import { C, FONT, ShowText } from './theme';

/** Real footage that can replace a placeholder. See CAPTURES.md. */
export type CaptureName = 'camera' | 'throw' | 'map' | 'moment' | 'golf';

export const hasCapture = (name: CaptureName): boolean =>
  getStaticFiles().some((f) => f.name === `captures/${name}.mp4`);

/** Plays public/captures/<name>.mp4 when it exists, otherwise the animated placeholder. */
export function CaptureOr({ name, children }: { name: CaptureName; children: ReactNode }) {
  if (!hasCapture(name)) return <>{children}</>;
  return (
    <Video
      src={staticFile(`captures/${name}.mp4`)}
      muted
      loop
      objectFit="cover"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    />
  );
}

/** Says on screen that a product shot is simulated. Disappears with a real capture. */
export function SimulatedNote({ name }: { name: CaptureName }) {
  const visible = useContext(ShowText);
  if (hasCapture(name) || !visible) return null;
  return (
    <div style={{ position: 'absolute', right: 89, bottom: 55, font: `400 22px ${FONT}`, color: C.text2 }}>
      Simulare, nu filmare
    </div>
  );
}
