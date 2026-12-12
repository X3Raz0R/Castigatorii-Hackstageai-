import { Composition } from 'remotion';
import { Levels } from './A-Levels';
import { Worlds } from './B-Worlds';
import { Proof } from './C-Proof';
import { Visual } from './V-Visuals';

const common = { durationInFrames: 60 * 60, fps: 60, width: 1920, height: 1080 } as const;
export function Root() {
  return (
    <>
      <Composition id="A" component={Levels} {...common} />
      <Composition id="B" component={Worlds} {...common} />
      <Composition id="C" component={Proof} {...common} />
      <Composition id="VR" component={Visual} defaultProps={{ name: 'inel-tokyo' }} durationInFrames={1} fps={60} width={1440} height={1440} />
      <Composition id="VP" component={Visual} defaultProps={{ name: 'telefon-camera' }} durationInFrames={1} fps={60} width={1200} height={2400} />
      <Composition id="VS" component={Visual} defaultProps={{ name: 'carusel-poze' }} durationInFrames={1} fps={60} width={1920} height={1080} />
    </>
  );
}
