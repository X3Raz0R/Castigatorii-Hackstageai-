# Three 60 s pitch films to choose from (1920 x 1080, 30 fps)

Each one borrows the **structure** of a pitch that won abroad. No footage, text or music was taken from them.

| File | Format borrowed | From |
|---|---|---|
| `src/A-Levels.tsx` | Start with the basics, then escalate; "built for" ending | JAYU, Google Gemini API competition winner, USA: youtube.com/watch?v=shnW3VerkiM |
| `src/B-Worlds.tsx` | One idea repeated in five named chapters | Hack the North 2022 winner, Canada: youtube.com/watch?v=9e8J4VNFXOM |
| `src/C-Proof.tsx` | Problem, solution, demo, impact, ask | The order hackathon pitch guides recommend |
| `src/crowd.tsx` | One portal, hundreds of people, your photo small among theirs; several portals in the plan | The team's own story |
| `src/V-Visuals.tsx` | Stills for the slides | `prezentare/vizuale-ppt`, `prezentare/Nibi-vizuale.pptx` |

## Render

```
npm install
node scripts/serve.mjs                 # leave running, reads ../video-demo/captures
python scripts/music.py A public/audio/A.wav    # needs numpy and scipy; same for B and C
python scripts/thumbs.py                # small crops for the wall
npx remotion render A out/A.mp4 --every-nth-frame=2 --crf=18   # 30 fps; drop the flag for 60
node scripts/visuals.mjs ../prezentare/vizuale-ppt
python scripts/deck.py ../prezentare/vizuale-ppt ../prezentare/Nibi-vizuale.pptx
```

## What is real, what is not

- Real: the app and portal screens, recorded on a laptop, not on a phone.
- Simulated (`src/crowd.tsx`): the wall with hundreds of photos and the row of phones that throw. Not a recording of the portal.
- The camera picture is stock footage (Mixkit). The people did not use Nibi. The mirror brands are invented.
- The physical ring and the phone body are a visualisation.
- Photos: nibiru.net and beach-please.ro with the organiser's permission, Wikimedia Commons (CC BY-SA). Map © OpenStreetMap contributors.
- Music: made with numpy, no samples.
