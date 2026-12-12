import { Composition, Still } from 'remotion';
import { Film, LENGTH } from './Film';
import { MapScene } from './scenes/MapScene';
import { Mosaic } from './scenes/Moment';
import { BrandedFrame } from './scenes/Festival';
import { ShowText, s } from './theme';
import { GolfCanvas } from './three/Golf';
import { WithTextures } from './three/common';
import { MAP_START, NibiruCanvas } from './three/Nibiru';

const MapPicture = () => (
  <WithTextures>
    <NibiruCanvas width={1600} height={1600} cam={MAP_START} frame={0} />
  </WithTextures>
);
const GolfPicture = () => <GolfCanvas size={950} t={1} frame={153} />;

const Clean = () => (
  <ShowText.Provider value={false}>
    <Film />
  </ShowText.Provider>
);
const MosaicPicture = () => <Mosaic size={1000} at={195} />;
const MapClean = () => (
  <ShowText.Provider value={false}>
    <WithTextures>
      <MapScene shift={230} />
    </WithTextures>
  </ShowText.Provider>
);
const FramePicture = () => <BrandedFrame r={500} />;

export const Root = () => (
  <>
    <Composition id="NibiPitch" component={Film} width={1920} height={1080} fps={30} durationInFrames={s(LENGTH)} />
    {/* Same film without titles: source of the deck's pictures (npm run deck-pictures) */}
    <Composition id="NibiClean" component={Clean} width={1920} height={1080} fps={30} durationInFrames={s(LENGTH)} />
    <Composition id="MapClean" component={MapClean} width={1920} height={1080} fps={30} durationInFrames={s(11)} />
    <Still id="MosaicPicture" component={MosaicPicture} width={1000} height={1000} />
    <Still id="FramePicture" component={FramePicture} width={1000} height={1000} />
    {/* Rendered once into public/photos by `npm run pictures` and reused as flat images */}
    <Still id="MapPicture" component={MapPicture} width={1600} height={1600} />
    <Still id="GolfPicture" component={GolfPicture} width={950} height={950} />
  </>
);
