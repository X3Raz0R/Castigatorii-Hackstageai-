# Handoff pentru al doilea Claude

> **Pentru om:** deschide a doua sesiune Claude în folderul `Castigatorii-Hackstageai` și scrie:
> „Citește `docs/HANDOFF.md` și fă tot ce scrie acolo.” Restul e pentru Claude.

---

You are **Claude 2** on a two-Claude team building **Nibi** for a hackathon. Deadline: roughly
12 hours from Saturday 12 December 2026, 10:00. Claude 1 is building the phone app in `app/`
with a swarm of agents right now. You own everything below. Work autonomously, use subagents
freely, and do not wait for Claude 1.

## 0. Read first (5 minutes)

1. `docs/ARCHITECTURE.md` — what Nibi is, the decisions already made, the design system.
2. `shared/contracts.ts` — room names, identities, env variables. `shared/rtc.ts` — LiveKit token.
3. `docs/venue-research.md` if it exists — facts about the festival for the pitch.

## 1. One-time setup

- **Plugins the human must enable for you** (ask them once, then carry on without them if they
  don't): *Remotion* and *video-shotcraft* (pitch video). Check with `ListPlugins`.
- **Skills already installed that you should use**: `pptx` (deck), `ui-ux-pro-max`,
  `design-deslop`, `design-review` (portal UI), `deep-research` (pitch numbers).
- Tools on this machine: Node 22, npm 10, ffmpeg, Python 3.12, Android SDK. No pnpm.
- Secrets: one `.env.local` at the repo root (see `.env.example`). The human fills it in.
  Everything you build must also run **without** keys in a local demo mode.

## 2. Ownership and rules

| You own | You must not touch |
|---|---|
| `portal/`, `video/`, `pitch/` | `app/`, `shared/`, `supabase/`, `docs/ARCHITECTURE.md` |

- Need a change in `shared/`? Write it under "Contract changes" at the bottom of this file and
  work around it; Claude 1 picks it up.
- Never run `npm install` inside `app/`. Your folders have their own `package.json`.
- Git: both Claudes may be working in the same checkout. Stage only your own paths
  (`git add portal video pitch`), never `git add -A`, never rewrite history, never switch branch.
  Commit when a piece works. Push only when the human tells you to.
- Report honestly: if something is simulated or untested, say so in your final summary.

## 3. Task A — Portal kiosk (`portal/`) — do this first

**What it is.** "The Portal" is a huge circular concrete-and-metal gate (think Stargate) with a
round screen and a camera that shows another place live. Nibi has many gates named after cities
and sponsors; one **custom gate** can be called from the phone app. At the hackathon a laptop
with a webcam plays the Portal. Your app is what runs full-screen on that laptop.

**Stack.** Vite + React + TypeScript in `portal/`, `envDir: '..'`, alias `@shared` → `../shared`,
dev server on port **5174**. `livekit-client`, `@mediapipe/tasks-vision`. Opened as
`http://localhost:5174/?gate=gate-custom` (the custom gate's id is fixed: `gate-custom`).

**Must have**

1. **Portal screen UI**: a big circular screen inside a ring, dark, cinematic, readable from 5 m.
   Gate name, city/sponsor label, live clock, a QR that opens the gate in the app
   (`nibi://g/gate-custom`), and a clear status: idle / incoming call / live / moderated.
2. **Sponsor T-shirt filter** on the local webcam: MediaPipe Pose (shoulders + hips) → warp a
   shirt graphic onto the torso, follows movement, handles two people. At least three invented
   sponsor shirts (no real brands), switchable with keys 1–3 and auto-rotating.
3. **Publish to LiveKit**: join `rooms.portal(gateId)` as `identities.portal(gateId)` and publish
   the **processed canvas** (`canvas.captureStream`) plus the microphone. Phone viewers in the app
   subscribe to this room and see the filtered feed.
4. **Calls from phones**: remote participants whose identity starts with `user:` publish camera
   and mic. Show the caller in the round screen with name and avatar.
5. **Moderation pipeline on everything shown on the big screen** (the point of the demo):
   - **Delay**: video and audio run a few seconds behind (default 3 s, configurable) using a frame
     ring buffer and a Web Audio `DelayNode`, so a decision can be made before a frame is shown.
   - **Obscene-gesture detector**: MediaPipe Hand Landmarker; detect a raised middle finger
     (middle finger extended, index/ring/pinky curled, with hysteresis) on the incoming stream.
   - **Automatic blur**: when detected, blur the hand region (or the whole frame if unsure) from
     slightly *before* the gesture until slightly after — possible because of the delay.
   - A **debug HUD** (key `D`) showing landmarks, the delay buffer, and a "blocked" counter, so
     the jury can see it working. Also apply the same pipeline to the local webcam in demo mode.
6. **No-keys demo mode**: with LiveKit not configured, everything runs on the local webcam only
   (filter + moderation + UI), with a visible "local demo" badge.
7. **Far side**: when nobody is calling, the round screen shows the far end of the gate — a
   looping city clip from `portal/public/far/`. Use only footage you are allowed to use
   (generate an abstract animated cityscape in canvas if you have none) and say which you did.

**Done when**: `npm run dev` in `portal/` shows the kiosk; raising a middle finger at the webcam
is blurred on screen with no un-blurred frame leaking; the shirt follows the torso; with keys in
`.env.local`, a browser tab joining the same room sees the published feed. Keep moderation in
`portal/src/moderation/` with unit tests for the gesture rule.

## 4. Task B — Pitch video (`video/`)

- **Format**: 60–90 s, 1920×1080, 30 fps, **text + music, no voice-over**, titles in English.
- **Tool**: Remotion in `video/`. Render to `video/out/nibi-pitch.mp4`.
- **Look**: same design system as the app (dark, ember `#FF5A2A`, Inter + Unbounded, squircles).
- **Footage**: real screen recordings of the app go in `video/public/captures/`. Claude 1 or the
  human drops them there when the app runs; build every scene so it works with a placeholder
  first and picks up the capture when the file exists. List the exact captures you need in
  `video/CAPTURES.md` (name, what to show, length).
- **Cinematic b-roll (Higgsfield)**: the human generates four 5-second, 16:9 clips on Higgsfield
  and drops them in `video/public/broll/` with the exact names below. Build each scene so it
  shows an original animated placeholder until the file exists, then uses the clip (cover-fit,
  slight slow zoom, our colour grade on top). App screen recordings stay the core of the video;
  b-roll is only for scenes 1 and 4 and the closing shot. Prompts to give the human as-is
  (no real people, artists, logos, brand names or readable text in any of them):
  1. `broll-01-crowd.mp4` — "Aerial drone shot at night over a huge beach music festival,
     tens of thousands of people, neon magenta and orange stage lights cutting through haze,
     the sea in the background, slow push-in, cinematic, anamorphic, no text, no logos."
  2. `broll-02-lost.mp4` — "Handheld shot from behind a young person in a dense festival crowd
     at night, holding a phone above their head and looking around for friends, laser beams
     overhead, shallow depth of field, faces not visible, cinematic, no text on the screen."
  3. `broll-03-reunion.mp4` — "Slow-motion silhouettes of a group of friends finding each other
     in a festival crowd and hugging, strong backlight from stage lights, lens flares, warm
     orange glow, cinematic, no faces in focus, no text."
  4. `broll-04-portal.mp4` — "Wide cinematic night shot of a giant circular concrete-and-metal
     gate standing on festival grounds, a glowing round screen in its centre showing a rainy
     neon city street, silhouettes of people walking towards it, light haze, no text, no logos."
- **Music**: only a track the team is allowed to use. If none is provided, leave the audio slot
  wired and silent, and say so. Never download copyrighted music.
- **Story** (adapt freely):
  1. The problem: tens of thousands of people, one overloaded network, "where are you?".
  2. Nibi: your crew live on a 3D map of the festival.
  3. Tap a stage to hear who is on; hold to watch it live from several angles; follow the route.
  4. Gates named after cities — meet "at Tokyo" — and the Portal with live filters and built-in moderation.
  5. Built for one bar of signal: a location update is **16 bytes**; everything else is preloaded.
  6. Business: licensed to the festival as its official app, then to other festivals.
  7. Team + logo.

## 5. Task C — Deck (`pitch/`)

- `pitch/nibi-pitch.pptx` with the `pptx` skill, 8–10 slides, **slides in English, speaker notes
  in Romanian** (the team presents in Romanian). 16:9, same visual identity.
- Slides: title · problem · solution · how it works (map, stages, gates) · built for weak signal
  (16-byte packet, offline-first, preloaded) · Portal + moderation · demo · business (licence to
  the festival, then other festivals) · what's next · team/ask.
- Also write `pitch/script-ro.md`: a 3-minute spoken pitch in Romanian plus a demo run-of-show
  (who holds which phone, what to tap, in what order, what to say if the network dies).
- Use real, sourced numbers for festival attendance (from `docs/venue-research.md` or your own
  research) and mark anything estimated as an estimate.

## 6. Order and time box

1. Portal kiosk: local demo mode working end to end (≈3 h), then LiveKit (≈1 h).
2. Deck + script (≈1.5 h) — can run as a subagent in parallel with the portal.
3. Video (≈2.5 h) — scenes with placeholders early, swap in captures at the end.
4. Last hour: rehearse the portal on the real laptop, fix what breaks.

## 7. What the app expects from you (integration points)

- The app's gate sheet shows two points of view per gate and subscribes to
  `rooms.portal(gateId)` for the live one. Only `gate-custom` is callable.
- A phone calling the custom gate joins that room with `identities.user(userId)` and
  `canPublish: true`, publishing camera + microphone.
- Room names are namespaced by `VITE_NIBI_NS` through `scopedRoom()` in `shared/rtc.ts` — always
  mint tokens with `mintRtcToken`, never build room names by hand.

## Contract changes

- 2026-12-12 (Claude 1, integrator): `Backend.rtcToken(room, opts)` now accepts optional
  `opts.identity` and `opts.name` (backwards compatible). Used by the phone stage camera to join as
  `identities.stageCam(...)`. Mock and cloud backends implement it; the portal is unaffected.
