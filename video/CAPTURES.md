# Captures for the film

The film works without any of these: every scene has an animated placeholder. Put a file in
`video/public/captures/` with exactly the name below and the scene uses it on the next render.
The "Simulare, nu filmare" note disappears from that scene by itself.

| File | Seconds used | How to film it | What must be seen |
|---|---|---|---|
| `camera.mp4` | 6.8 | Phone screen recording, portrait | The app opens on the camera. Shutter at about 2.5 s. The photo shrinks into the album. "Aruncă pe portal" is tapped at about 5.9 s. |
| `throw.mp4` | 15 | Filmed with a second phone, **landscape**, steady, 1080p or better | The hero shot. Phone in the foreground on the right, portal behind it. Hold still 2.5 s, flick at about 3 s, photo on the portal by 5 s, then stay on the portal. Keep the left 45% of the picture calm: the titles go there. |
| `map.mp4` | 11 | Phone screen recording, portrait | Finger drags the corner between 1 s and 2 s, the circle opens. Friends at 5 s, the route at 7 s. |
| `moment.mp4` | 7.5 | Screen recording of the portal laptop in mode `2` | The mosaic reshuffles at least once (throw a photo, or wait up to 34 s). It is cropped to the middle circle. |
| `golf.mp4` | 5.1 | Screen recording of the portal laptop in mode `3` | Ball hit at about 2.1 s, in the hole by 4.5 s. Cropped to the middle circle. The drawn phone disappears from the scene. |

Rules:

- MP4, H.264. Any size; the picture is cropped to fill. A clip that is too short loops, so film a little more.
- Film on airplane mode plus the laptop hotspot, notifications off, so no names or messages show.
- Only people who agreed to be in the film. No music playing, no logos or brand shirts in view.
- If a clip is simulated or sped up, keep saying so: `SimulatedNote` is in `src/captures.tsx`.

## Photos

`public/photos/*.jpg` are illustrations drawn by `scripts/make-photos.mjs`. A real photo with the same
name, exactly 1080 x 1440, replaces one everywhere, film and deck. `friends.jpg` is the hero photo.
Running `npm run photos` again would overwrite it. With real photos or footage in, also correct the
"desenate în cod" line in `src/scenes/Logo.tsx` and the footers in `pitch/build-deck.cjs`.

## Music

The film is silent. If you get licensed music, save it as `public/audio/music.mp3`. Nothing else to change.
The contest forbids third-party music without permission.

## Commands (from `video/`)

| Command | What it does |
|---|---|
| `npm install` | once |
| `npm run studio` | live preview |
| `npm run render` | writes `out/nibi-pitch.mp4`, 73 s, 1920 x 1080, 30 fps (about 4 minutes on this laptop's GPU) |
| `npm run photos` then `npm run pictures` | redraws the illustrations, the map slice and the golf picture |
| `npm run deck-pictures` | pictures used by `pitch/build-deck.cjs` |

`out/`, `public/captures/` and `public/audio/` are not in git. Copy the rendered film by hand.
