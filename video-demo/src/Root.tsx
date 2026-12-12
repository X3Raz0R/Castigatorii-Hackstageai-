import { Composition } from 'remotion';
import { Film } from './Film';
import { FPS, LENGTH } from './story';

export function Root() {
  return <Composition id="NibiDemo" component={Film} durationInFrames={LENGTH * FPS} fps={FPS} width={1920} height={1080} />;
}
