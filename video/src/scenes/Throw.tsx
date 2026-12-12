import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { CaptureOr, SimulatedNote, hasCapture } from '../captures';
import { C, seg } from '../theme';
import { Plaza } from '../three/Plaza';
import { Title } from '../ui';

/** The hero: one flick, one photo, one landing. */
export function Throw() {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.bg, opacity: seg(f, 0, 0.6) }}>
      <CaptureOr name="throw">
        <Plaza />
      </CaptureOr>
      {hasCapture('throw') ? <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(14,11,12,0.82), rgba(14,11,12,0) 58%)' }} /> : null}
      <Title lines={['Un gest', 'în sus.']} from={0.7} to={2.9} top={300} size={110} />
      <Title lines={['Și poza ta e', 'pe portal.']} from={6.0} to={10.0} top={300} size={110} />
      <Title lines={['Telefonul tău e', 'cel mai mic', 'portal.']} from={11.6} top={250} size={96} />
      <SimulatedNote name="throw" />
    </AbsoluteFill>
  );
}
