import { Audio } from '@remotion/media';
import { getStaticFiles } from '@remotion/studio';
import { AbsoluteFill, Sequence, staticFile } from 'remotion';
import { Camera } from './scenes/Camera';
import { Crowd } from './scenes/Crowd';
import { Festival } from './scenes/Festival';
import { Golf } from './scenes/Golf';
import { Logo } from './scenes/Logo';
import { MapScene } from './scenes/MapScene';
import { Moment } from './scenes/Moment';
import { Scattered } from './scenes/Scattered';
import { Throw } from './scenes/Throw';
import { C, s } from './theme';
import { WithTextures } from './three/common';

/** Seconds. Start times are below; the throw is the longest scene on purpose. */
export const LENGTH = 73;

export function Film() {
  const music = getStaticFiles().some((f) => f.name === 'audio/music.mp3');
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <WithTextures>
      <Sequence name="1 Crowd" from={s(0)} durationInFrames={s(7.5)}><Crowd /></Sequence>
      <Sequence name="2 Scattered photos" from={s(7.5)} durationInFrames={s(5.2)}><Scattered /></Sequence>
      <Sequence name="3 Camera" from={s(12.7)} durationInFrames={s(6.8)}><Camera /></Sequence>
      <Sequence name="4 Throw" from={s(19.5)} durationInFrames={s(15)}><Throw /></Sequence>
      <Sequence name="5 Map" from={s(34.5)} durationInFrames={s(11)}><MapScene /></Sequence>
      <Sequence name="6 Create your moment" from={s(45.5)} durationInFrames={s(7.5)}><Moment /></Sequence>
      <Sequence name="7 Golf" from={s(53)} durationInFrames={s(5.1)}><Golf /></Sequence>
      <Sequence name="8 Festival" from={s(58.1)} durationInFrames={s(7.4)}><Festival /></Sequence>
      <Sequence name="9 Logo" from={s(65.5)} durationInFrames={s(7.5)}><Logo /></Sequence>
      </WithTextures>
      {/* Silent until someone adds licensed music as public/audio/music.mp3 */}
      {music ? <Audio src={staticFile('audio/music.mp3')} /> : null}
    </AbsoluteFill>
  );
}
