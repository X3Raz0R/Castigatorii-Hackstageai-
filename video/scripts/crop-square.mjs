/** Square crops for the round pictures in the deck. Runs after `npm run deck-pictures`. */
import sharp from 'sharp';

for (const name of ['friends', 'stage'])
  await sharp(`public/photos/${name}.jpg`).extract({ left: 0, top: 360, width: 1080, height: 1080 }).resize(800, 800).toFile(`out/deck/${name}-square.jpg`);
