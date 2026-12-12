# Nibi v2 — build brief

Written Saturday 12 December 2026, 14:45. Demo deadline: the same day, 22:00.

**This file overrides `HANDOFF-STATE.md`, `HANDOFF.md` and the product, navigation, colour and
ownership sections of `ARCHITECTURE.md`.** The old product is mostly scrapped.

- **Keep:** the map start (`app/src/features/map/`, `app/src/data/`, `docs/venue-research.md`) and
  the design skills in `.claude/skills` and `.claude/commands`.
- **Reuse only if it saves time:** the Capacitor/Android build, `lib/` helpers, the backend seam.
- **Do not carry over:** the old screens, tab bar, ticket onboarding, chat, calls, ember accent.
- Where this brief and the final mockups in `docs/ui/` disagree on looks, the mockups win. On
  behaviour, this brief wins.

## 1. The product in one paragraph

Nibi opens straight on the camera. You pick who the photo is for, shoot (front and back together
if you want), and it lands in your own album and in that group's album. Pull the top-left corner
and a circle opens onto a 3D map of Nibiru: your friends live, your photos grouped by place and
hour, a route to anyone. Around the festival stand big round portals, like the New York–Dublin
Portal. **Flick your phone upwards and your photo flies onto the portal's screen.** That flick is
the wow moment of the demo; everything else supports it.

## 2. Screens and behaviour

### 2.1 Camera (home, opens first, no account, no onboarding)

- Full-bleed live preview.
- **Top left:** a quarter circle showing a live slice of the map. Drag it or tap it → map (§2.2).
- **Top right:** settings, and below it the **Double** toggle.
- **Bottom centre:** round shutter built like a small portal ring; above it the `Foto / Video` switch.
- **Bottom left — "Pentru":** who the next shot is for. Just me, a group, or one person. The tile
  always shows the current choice, so nobody posts to the wrong group.
- **Bottom right — albums:** thumbnail of the last shot. Opens Mine / groups / people.
- Every shot is saved to your own album **and** to the chosen group's or person's album.
- **Double mode:** the second camera sits in a small **circle** (not BeReal's rectangle). Drag it to
  any corner; tap it to swap the two views. It stays swappable when viewing the photo later.
- After a shot: the photo, `Trimite`, `Aruncă pe portal`, retake. No filters, no captions.

### 2.2 Corner transition

- The map slice is always visible. Dragging grows the circle **under the finger**, one to one.
- Release past 38% of the screen diagonal, or with a fast flick, and it completes; otherwise it
  springs back. Tap does the same without dragging.
- On the map the mirror image applies: a live camera slice in the **bottom right** corner.
- Implement as an animated circular `clip-path` over two mounted layers; pause the hidden layer.
- Reduced motion: 200 ms cross-fade.

### 2.3 Map

- Full-screen 3D Nibiru at night. This is the showpiece: stages, sea, Ferris wheel, planets and
  portals must read as objects, not as grey boxes.
- **Friends live:** round photo bubbles. Tap → route.
- **Photos by zone:** never individual pins. Photos gather into large zones (Portal Tokyo, Galaxy
  stage, beach…), shown as one stack with a count. Tap a zone → its photos grouped by hour, with a
  time scrubber.
- **Stages:** tap → who plays now.
- **Route:** dashed pink walking path to a friend, stage or portal, with minutes.
- **Portals:** standing rings. Two kinds: **real cities** (Tokyo, Rio, Berlin…) and **imagined
  planets** placed near the venue's Planets Museum. Some carry a game badge.

### 2.4 Portal screen (laptop, full screen, plays the physical portal)

Seven portals, one relay process, one address each (`PORTALS` in `shared/v2.ts`, `.\demo.ps1 -Portal <name>` or `-All`).
Each has its own code, its own wall and does one thing; only Tokyo has all the modes and keys.

| `localhost:` | Portal | Shows |
|---|---|---|
| 5180 | Tokyo | everything below, keys `1` `2` `3` `4` `W` |
| 5181 | Golf | the golf course (§2.6) |
| 5182 | Bulevard | a real recording of a city avenue, labelled "Filmare reală", never "live" |
| 5183 | Festival | a real recording from a festival crowd, labelled the same |
| 5184 | Oglinda | the mirror (§2.8) |
| 5185 | Planeta Kepra | the planet |
| 5186 | Brand | a logo; thrown photos circle it and fill the ring from the rim inwards. `B` brand, `U` fill with sample photos |

Both recordings are Mixkit clips (Stock Video Free License, not in git, fetched by `portal/scripts/models.mjs`).

Tokyo's modes, switchable by keyboard `1` `2` `3` `4`:

1. **Throw** — idle shows the city or planet. A thrown photo flies in from the bottom, settles with
   a bounce, shows for a few seconds, then joins the collage.
2. **Create your moment** — a dense mosaic of everything people left here, reshuffling every 34 s.
   The newest photo is always large. Must look full with 5 photos and with 200 (seed images ok,
   label them as samples in the repo).
3. **Golf** — the phone is the club (§2.6).
4. **Mirror** — the live camera changes whoever stands in front (§2.8).

Only photos a person deliberately throws or leaves go on the portal, never a group album. Key `X`
removes the photo on screen at once. Other keys: `W` next world, `F` full screen, `M` room for the
phone's screen, `H` help.

### 2.5 The throw

- Upload the photo to the portal in the background **as soon as "Aruncă pe portal" opens**. The
  gesture then only sends a tiny "show it" message, so it feels instant.
- Detect with `devicemotion`: an upward acceleration spike followed by a stop. On screen the photo
  leaves through the top edge; haptic tick; it enters the portal from below.
- Copy says **"Fă un gest în sus"** and asks people to hold the phone firmly. Nobody lets go of it.
- Fallback that always works: swipe the photo up with a finger.
- Target: under 500 ms from gesture to pixels on the portal.

### 2.6 Golf (Wii Sports style)

- Course and ball on the portal. The phone shows only a club, a power ring and one button.
- Hold the button, swing, the peak speed sets power and the phone's yaw sets direction.
- Three holes (hills, crater, moving moon) with par, a total and today's best five on the portal.
- Fallback: drag back and release on the phone.

### 2.7 Identity, guest only

No accounts. First launch creates an anonymous id on the device. The first time you share, you
type a name. Groups are joined by QR or link.

### 2.8 Mirror (key `4`, added the same evening)

Drawn on the laptop, no internet. The camera runs only while the mirror is up. Code: `portal/src/mirror/`.

| Key | What |
|---|---|
| `←` `→` | Nineteen looks: sunglasses, can, perfume (meant to look filmed), nine filters (flower crown, neon outline, cat-ear headphones, echo, butterflies, comic, crown, stardust, video tape), then the party looks. All brands invented |
| `S` | Real beside changed |
| `B` | Type your own brand: name, colour, logo |
| `Space` | 3-2-1, then a photo to take home by QR, on any phone on the portal's Wi-Fi |
| `N` | Sponsor report: mirror appearances ("apariții în oglindă", not unique people), seconds, raised hands, photos |
| `V` | Recorded film when there is no camera (Mixkit, free licence, not in git) |
| `K` | Next camera |
| `R` | Realistic mirror, below |

**Realistic mirror.** The camera goes through a video model on fal.ai: Decart Lucy 2.6 ($0.02/s), or
Eden Live 5B by VAST ($0.0035/s) with `E`. Needs internet and `FAL_KEY` in `.env.local`.
**Status: wired, tested only against a simulated model, never run with a real key.** Do not present
it as proven. Here the video leaves the laptop, so people must agree before they stand in front.

**Money.** A sponsor buys a look: €1,500–3,000 an evening, €7,500–15,000 a week, €30,000–60,000 a
season. Our estimates, not tested prices: `docs/PORTAL-COSTS.md`.

## 3. Visual system

**Colour — golden ratio, 61.8 / 23.6 / 9 / 5.6.** Each share is the previous split by φ. Measure it
on chrome, not on camera or map pixels.

| Share | Role | Value |
|---|---|---|
| 61.8% | base, warm near-black | `#0E0B0C` |
| 23.6% | surfaces | `#1B1618`, raised `#2A2225` |
| 9% | text | `#F7F0F2`, secondary `#B3A6AA` |
| 5.6% | **Nibiru pink**, the site's own primary | `#FFA0D1`, pressed `#FF8AC6`, text on it `#2B0A1B` |

- Pink means "you can act here" or "this is selected". One pink focal point per screen. Never glow,
  gradient or decoration.
- Zone colours on the map step round the wheel by the golden angle (137.5°) from the pink, so they
  stay distinct: `#EC93C1` `#A7EC93` `#9993EC` `#ECB393` `#93ECCD`. Map only, never in chrome.
- All text pairs above were calculated at 6.6:1 or better.

**Size scale:** 8 · 13 · 21 · 34 · 55 · 89. Margin 21, side tiles 55, shutter 89, corner slice
radius 89. Text 13 / 17 / 21 / 34. Minimum touch target 44.

**Edges:** continuous corners (`corner-shape: squircle` with `border-radius` fallback). Nested
corners are concentric: inner radius = outer radius − gap. Hairline inside edge, no drop-shadow
stacks. Blur only on controls that float over camera or map.

**The signature is the circle:** corner slice, shutter, transition and portals are all the same
ring; the second camera of a Double is a square with the same line. Everything else stays quiet.

**Motion:** springs (stiffness 380, damping 32), press scale 0.97, only `transform`, `opacity` and
`clip-path`.

**Avoid:** purple gradients, glow, glass on everything, cards inside cards, emoji icons, centred
marketing copy, sparkles. Run `design-deslop`, then `design-review`, before calling a screen done.

## 4. Technical traps, decided in advance

1. **Both cameras at once works on few Android phones.** CameraX needs a device that lists a
   front+back concurrent pair; WebView support is unknown. Build Double **sequentially first**:
   capture back, switch, capture front, about a second apart, with a "don't move" ring. Live dual
   preview is an upgrade only if the demo phone supports it. Do not claim "simultaneous" otherwise.
2. **Android's back gesture owns the left and right screen edges.** The corner drag will fight it.
   Set `setSystemGestureExclusionRects` natively on the two corner zones (about 200 dp in total is
   honoured) and keep tap as the sure way in.
3. **No cloud keys exist and venue Wi-Fi may isolate devices.** Make the portal laptop run a small
   local relay (HTTP upload + WebSocket), phones joined to the **laptop's hotspot**. The demo then
   needs no internet. Put it behind the backend seam so Supabase can replace it. An `https` WebView
   blocks plain `http` calls: solve this in the Capacitor config in the first hour, not at 21:00.
4. Never send photos through the public MQTT broker.
5. **The map is MapLibre with extrusions.** Keep it and its geometry. Put hero objects (portals,
   planets, main stage) in one custom 3D layer instead of rewriting the engine.
6. Camera and map both on screen during the transition is the heaviest moment. Test it on the phone
   first, not last.

## 5. Order of work

Each step ends running on a **real phone**. Commit after each one.

| Until | Step | Done when |
|---|---|---|
| 15:45 | Tokens, camera screen, APK on both phones | Opens on camera, takes a photo, saves it |
| 16:45 | Relay + portal page + **throw** | A flick puts the photo on the laptop in under 500 ms |
| 17:45 | "Pentru" picker, groups by QR, albums, Double | Phone A shoots for a group, phone B sees it |
| 19:00 | Corner transition + map restyle, portals, friends, zones, route | Drag opens the map smoothly and returns |
| 19:45 | Create your moment | Mosaic reshuffles; a thrown photo joins it |
| 20:45 | Golf | One hole playable with a swing |
| 20:45 | **Feature freeze.** Design review, fixes, rehearsal, backup screen recording | Demo run three times in a row |

**If late, cut in this order:** golf (show the mockup as "next"), video, time scrubber, live
friends (keep simulated ones, and say so), live dual preview. Never cut the throw.

Suggested split, one writer per folder: **A** camera + albums · **B** map + transition ·
**C** portal page + relay + throw + golf. The lead owns tokens and shared types, and writes them
before the split.

## 6. The demo this must produce (90 seconds)

1. Open the app: it is already the camera. Set "Pentru" to the group, shoot in Double.
2. The second phone already has the photo.
3. **Flick the phone up: the photo lands on the big portal.** Pause here.
4. The portal turns into Create your moment, with that photo inside the mosaic.
5. Pull the corner: the circle opens onto Nibiru. Friends, zones by hour, route to Portal Tokyo.
6. Someone from the jury takes one golf swing.

## 7. Report honestly

Say what ran on a real phone, what ran only in a browser, and what is simulated. Verify with
`npx tsc -p tsconfig.app.json --noEmit`, `npx vitest run` and `npm run build` from `app/`.
