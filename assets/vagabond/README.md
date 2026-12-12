# Vagabond outfit portal: visuals

Concept for a sponsor portal that works as a fitting room: you stand in front of the ring, see yourself dressed,
change pieces, keep the outfit in the app and pick it up at the stand. Film: [`film/portal-vagabond.mp4`](film/portal-vagabond.mp4) (33 s).

**Everything here is a concept.** People and clothes were generated with AI (Google Nano Banana, through Higgsfield) on
12 December 2026. The people do not exist. These are not real Vagabond products, and the lettering is plain type, not the
brand's logo: replace both with the brand's own files before this is shown as a real campaign.

| Folder | What | Format |
|---|---|---|
| `tinute/` | 13 looks, 7 on a man and 6 on a woman. Same person, same pose, same place in the frame, so one can replace another in the ring; they can also be cut at the waist (54.8%) and ankles (85.8%) and mixed at a scale of 1.13 | 1200×1200 webp |
| `piese/` | 8 separate pieces, cut out | 800×800 webp, transparent |
| `imprimeuri/` | 4 fronts for the laptop mirror, in the proportions of `SHIRT_W` × `SHIRT_H` (512×640), chest at about a third of the height | 1024×1280 webp |
| `ecrane/` | 3 app screens: portal sheet, outfit picker, saved outfit. Mockups with the app's tokens, not built yet | 1080×2340 webp |
| `scene/` | Arriving at the portal; leaving it with the clothes | 2752×1536 webp |
| `film/` | The film, its cover, and the Remotion source (`sursa/`) with the generated score | mp4, jpg, tsx |

## Where they can go (not wired yet)

- **Portal mirror** (`portal/src/mirror/campaigns.ts`): a campaign with `lookbook: true` whose `shirts(g, i)` draws
  `imprimeuri/<i>` with `g.drawImage(img, 0, 0, SHIRT_W, SHIRT_H)`. The pictures must be loaded before `shirtSheet()` runs,
  and the sheet drawn again (`again = true`) when they arrive. The vest has no lettering.
- **App portal sheet** (`app/src/features/map/PlaceSheet.tsx`): a look inside the portal's window, `piese/` in the picker.
- The files are shared by both projects; copy what is used into `portal/public/` or `app/public/`.

Note for the team: `portal/public/brands/` is git-ignored because real brands were meant to stay off this public
repository. This folder is here on the product owner's explicit request.
