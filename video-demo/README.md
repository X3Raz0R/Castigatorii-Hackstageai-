# Nibi demo film (47 s, 1920 x 1080, 60 fps)

Phone to portal, using the **real app and the real portal page**, recorded frame by frame on one virtual clock.
Separate from `video/` (the older 73 s illustrated film).

## Render

```
npm install
node scripts/serve.mjs captures     # leave running
npm run render                      # out/nibi-demo.mp4, about 5 minutes
```

| File | What it holds |
|---|---|
| `src/story.ts` | all timing, camera moves and which recording is on screen |
| `src/world.ts` | the 3D hall: ring (the portal's own steel shader), phone, flying photo |
| `src/Film.tsx` | titles, map, logo, credits |
| `scripts/music.py` | original soundtrack and effects, numpy + scipy, no samples |
| `capture/` | the recording rig; the paths at the top point to a temporary copy of `app/` and `portal/` |
| `captures/` | the recorded pictures, about 1.7 GB, not in git |

## What is real, what is not

- Real: every app and portal screen, including the throw, the collage, the mirror looks, golf and the map. Recorded on a laptop, not on a phone.
- The camera picture is stock footage (Mixkit), fed to the app in place of a camera. The people did not use Nibi.
- The 3D hall and the phone body are a visualisation. The brands in the mirror are invented.
- Photos: nibiru.net, beach-please.ro, PinkBeachPlanet / Wikimedia Commons (CC BY-SA 4.0). Map © OpenStreetMap contributors.
