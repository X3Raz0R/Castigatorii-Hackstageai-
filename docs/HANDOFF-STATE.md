# Nibi — state of the project and handoff

Written Saturday 12 December 2026, about 13:00. Hackathon deadline: the same day, about 22:00.
Read this first, then `docs/ARCHITECTURE.md`.

## What Nibi is

The festival layer for **Nibiru / Beach, Please!**: your crew live on a 3D map of the venue,
stage icons that play the artist on now, live stage cameras, walking routes, gates named after
cities as meeting points, the Portal, chat and calls — built to keep working on one bar of
signal. Android only for the hackathon; two real phones plus a laptop acting as the Portal.

## Where things stand

| Part | State |
|---|---|
| Phone app (`app/`) | Built, integrated, reviewed, fixed. Runs in the browser on the mock backend. Debug APK builds. **Never run on a real phone.** |
| Cloud backend (`app/src/lib/backend/cloud/`, `supabase/`) | Written and unit-tested with fakes. **Never run against real services** — no keys exist yet. |
| Portal kiosk (`portal/`) | **Not started.** Brief: `docs/HANDOFF.md` Task A. |
| Pitch video (`video/`) | **Not started.** Brief: `docs/HANDOFF.md` Task B (includes four Higgsfield b-roll prompts). |
| Deck + script (`pitch/`) | **Not started.** Brief: `docs/HANDOFF.md` Task C. |
| Bump research | Done: `docs/bump-research.md`. |
| Three "on top of Bump" additions | Proposed, **not decided, not built** (see below). |

## Run it

All commands from `app/`.

```
npm install                      # once
npm run dev                      # http://localhost:5173 — use a phone-sized viewport
npx tsc -p tsconfig.app.json --noEmit
npx vitest run                   # 42 files, 491 tests at last run
npm run build
node scripts/fetch-snippets.mjs  # re-fetch the 14 song snippets (git-ignored audio)
node resources/android.cjs build # cap sync + gradle; needs Android Studio's JDK and the SDK
```

APK: `app/android/app/build/outputs/apk/debug/app-debug.apk` (17.5 MB, not in git).
Install on a USB phone and other Android details: `docs/ANDROID.md`.
The in-app browser preview is configured in `.claude/launch.json` (`nibi-app`).

After a fresh clone the snippets are missing: run `fetch-snippets.mjs` before building,
otherwise stage icons play nothing.

## Checked by hand in a browser (mock backend, 375×812)

- Onboarding: welcome → demo ticket → name → location step → "You are in" with a Nibi id.
- Nibiru 3D map renders (stages, kiosks, ferris wheel, camping) with simulated friends moving.
- Stage icon: first tap plays the snippet (audio element really playing), second tap opens the
  stage sheet (points of view, on now, up next, programme).
- "Take me there": route drawn on the walkway graph with distance and walking time.
- Chat list with unread badges, Crew list, Ticket pass with QR all render.

## Not checked — treat as unproven

- Anything on a real phone: GPS, background 60 s ping, camera, QR scanning, haptics, back button,
  WebView audio autoplay, `corner-shape`, performance.
- Two real users seeing each other (needs cloud keys and two phones).
- Calls, live stage camera, calling the Portal (need LiveKit keys).
- Photo capture → gallery → send-when-online; voice notes; contacts matching.
- The Hackstage venue (real streets around the phone's GPS fix) — the browser pane blocks location.
- Romanian UI was not looked at screen by screen.

## What is demo data and what is real

- **Simulated when there are no keys**: the six friends on the map and their chat replies
  ("Demo crowd", switchable in settings); any well-formed ticket code is accepted.
- **Sample data by decision of the team**: programme times (artist names are real); gate names
  and positions; the "crowd cam" and the far side of gates are generated animations because no
  footage exists.
- **Bundled on purpose** (the offline promise): the Nibiru map geometry, built from the real stage
  and gate positions in `docs/venue-research.md`; song snippets (Deezer 30 s previews, fetched by
  script, cut to 15 s).
- **Real code paths**: GPS and background ping, friends by QR / id / contacts, 16-byte location
  packets over MQTT, chat outbox, media upload, calls and live video over LiveKit, A* routing.
  They switch on automatically once `.env.local` exists at the repo root.

## Cloud setup still to do (the human)

`docs/CLOUD-SETUP.md` (Romanian, step by step): Supabase project + run `supabase/schema.sql`,
LiveKit Cloud project, copy `.env.example` to `.env.local` and fill it in, pick a `VITE_NIBI_NS`.
Then `node app/scripts/cloud-smoke.mjs` checks all three services.

## Bug found and fixed during the browser check

The map was black in both dev and the APK: maplibre-gl 6 looks for its worker file next to its
own module, which does not exist after bundling. Fixed in `features/map/useMapEngine.ts`
(`?worker&url` import + `setWorkerUrl`) and `vite.config.ts` (`worker.format: 'es'`). The APK
was rebuilt after the fix. This is exactly the kind of failure only a real run shows — expect
more of them on the phones.

## Known issues, most visible first

1. At the default zoom the stage, gate and friend markers overlap heavily; needs priority and
   collision rules (hide gate labels when zoomed out, keep stages on top).
2. The permission banner covers the venue switcher until dismissed.
3. Onboarding location step: the icon's glow is clipped at the top-left corner.
4. Main JS chunk is 2.4 MB (maplibre + livekit on the home path).
5. The background-location plugin runs native GPS at 1 Hz; only our publishing is throttled.
6. `docs/ARCHITECTURE.md` low-bandwidth principles 2 and 4 are worded more strongly than the
   code delivers: the location payload is 16 bytes but about 45 bytes as an MQTT message, and
   live video ramps up from the low layer over 4 s rather than staying on it. Settings and
   onboarding copy were already corrected; the document was not.

Full review trail: `docs/INTEGRATION-REPORT.md`. Each agent's own notes: `docs/agent-reports.md`.

## Bump: what the research found and how Nibi is positioned

- No evidence that Bump (amo, the Zenly founders; very big in Romania) built anything for
  Beach, Please! or Nibiru — no festival mode, stage icons or venue layer. Its Instagram and
  TikTok could not be checked. Do not claim otherwise to the jury without a screenshot.
- Bump has no public API, SDK or friend import. "On top of Bump" is positioning, not integration.
- Line: *Bump shows where your friends are every day; Nibi is the festival layer it lacks* —
  works on one bar, friends on the venue map, stages that play, routes, gates as meeting points.
- Proposed additions, waiting for a yes/no from the team:
  1. Crew invite link / QR that can be dropped into a Bump chat and joins the whole crew.
  2. "At Main Stage · 12 min" under each friend (which stage or gate they are at).
  3. "3 of your crew are here" on stage icons.
- Wording: present chat as "messages that wait for signal", keep calls secondary, avoid the
  word "bump" in the app, mention invisible mode (audience is 14+).

## How the team is working

- The lead session (desktop app, Fable) **only orchestrates**; every agent it spawns runs on
  **Opus**. The human asked for this explicitly because of subscription usage.
- Extra `claude` terminals in this folder take whole tasks from the handoff files. One runs on a
  second Max subscription. Two were started with API keys; one of those answered
  "Credit balance too low", so check billing before relying on them.
- Messages between sessions are held for approval in the receiving terminal and expire if not
  approved; giving a terminal its task by typing it there is the reliable way.
- Ownership of folders is in `docs/ARCHITECTURE.md` and `docs/HANDOFF.md`. Two writers never
  work in the same folder.

## Next steps, in order

1. Cloud keys in `.env.local`; run the smoke script; rebuild the APK.
2. Install on both phones; walk the demo script end to end; fix what breaks (expect WebView
   permission, audio and layout issues).
3. Start the Portal kiosk — it is the longest remaining build and the visual centrepiece.
4. Deck + Romanian script, then the video (screen captures can only be recorded once step 2 works).
5. Marker decluttering and the three Bump additions if the team says yes.
6. Final hour: rehearse on the real devices with the network both good and deliberately bad
   (Settings → Simulate signal).

## Demo shortcuts to say out loud

LiveKit tokens are signed in the client with a bundled secret; Supabase uses the anon key with
open row policies; the default MQTT broker is public and isolated only by namespace; programme
data is sample data.
