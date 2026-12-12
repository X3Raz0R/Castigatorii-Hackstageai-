# Agent reports (first swarm)

--- foundation-ui report ---
**foundation-ui report**

The design system, primitives, shell, settings sheet and all entry-point stubs are written and `tsc -p tsconfig.app.json --noEmit` is clean. Nothing has been rendered in a browser or on a device.

**Not done:** the relayed user request to switch to "bypass all permissions". I can't weaken my own permission mode; the user has to change that themselves.

**Written** (under `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\`)
- `src/styles/{tokens,base,ui,shell}.css`; `src/index.css` deleted.
- `src/ui/*`: every primitive in the brief plus `ErrorBoundary`, `haptic`, `formatBytes`, `spring`, `EmbeddedContext`, exported from `@/ui`.
- `src/state/ui.ts`, `src/lib/i18n.ts`, `src/App.tsx`, `src/main.tsx`, `src/features/settings/{SettingsSheet.tsx,strings.ts}`, `src/assets/Logo.tsx`, `public/favicon.svg`.
- 20 stubs, created only where no file existed.

**Tests:** `npx vitest` and `oxlint` cannot start because the win32 native bindings (`@rolldown/binding-*`, `@oxlint/*`) are missing from `node_modules`. The android agent needs to reinstall. My four test files (21 cases) pass through a temporary Node shim instead.

**Untested:** sheet touch handoff, haptics, hardware back and `corner-shape` on a real Android WebView.

**What other agents must know**
- **Overlays:** `Sheet` and `Screen` portal to `body`, close via `useUi.close()` by default, and animate their own exit.
- **Sheet:** the default detent is `'auto'`. Add `data-sheet-no-drag` to children that own vertical gestures. `modal={false}` keeps the map interactive.
- **Tabs:** non-map tabs are boxed between `--chrome-top` and `--tabbar-space`. A `<Screen title>` at a tab's root lays out inline automatically. A Screen meant as a local overlay inside a tab whose root is not a Screen needs `embedded={false}`.
- **Map agent:** keep clear of the top-left avatar and top-right link chip using `--chrome-top` and `--tabbar-space`.
- **Back handling:** `goBack()` closes the top Sheet/Screen, then other overlays, then returns to the map tab, then minimises the app.
- **Additions beyond the brief:**
  - `useUi` also has `closeAll`, `toasts` and `dismissToast`.
  - Settings has a "Simulate signal" control using `useLink.setOverride`.
  - Tab badges read `useChat.unread` and `pending_in` friends.
  - Tabs, overlays and hosts are wrapped in error boundaries.
  - The splash is held for at least 350 ms.

No TODO(integration) items.

--- foundation-data report ---
**foundation-data report**

All files are under `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\src\`. `tsc -p tsconfig.app.json --noEmit` is clean for the whole project.

**Not done:** the relayed user request asked me to switch to "bypass all permissions". I did not change the permission mode; the user must do that themselves.

**Tests not run under vitest.** `npx vitest` cannot start: `node_modules/@rolldown/binding-win32-x64-msvc` is missing (and `@oxlint` is empty), so `vite` dev/build will likely fail the same way. The android agent needs to re-run `npm install`. I ran all 57 tests through a scratch Node harness instead and they pass.

**Written**
- `lib/`: `env.ts`, `ids.ts`, `geo.ts`, `hash.ts`, `storage.ts`, `platform.ts`, `boot.ts`
- `lib/backend/`: `index.ts`, `mock.ts`, `sim.ts`
- `state/`: `session.ts`, `friends.ts`, `link.ts`, `chat.ts`, plus initial `map.ts`, `player.ts`, `call.ts`
- `data/`: `venues.ts`, `stages.ts`, `gates.ts`, `walkways.ts`, `lineup.ts`, `index.ts`
- Tests: `lib/{geo,ids,hash,wire}.test.ts`, `lib/backend/{mock,sim}.test.ts`, `state/chat.test.ts`, `data/data.test.ts`

**Simulated or untested**
- Nothing was run in a browser: cross-tab BroadcastChannel, canvas avatars and IndexedDB persistence are untested (tests used an in-memory bus and storage fallbacks).
- The cloud path in `index.ts` is untested; it loads `./cloud/index.ts` via `import.meta.glob` and uses top-level await.
- Bots decline calls after 4.5 s.
- `routeBetween` is a straight line.
- Programme times and most snippet titles are sample data.

**Other agents must know**
- `useFriends.setMyFix` only stores the fix. The location feature must call `backend.publishLocation` itself.
- The custom gate has id `CUSTOM_GATE_ID` in both venues. Use `gateById(id, venueId?)` or `customGate(venueId)`.
- Hackstage stage and gate objects are mutated in place when the anchor moves. Re-render with `useVenuesRevision()` from `@/data`.
- `useLink.setOverride` also drives the mock backend's link.
- Additions beyond the documented store API: `useChat.setActive/retry/discard/totalUnread`, `useMap.focusRequest`, `usePlayer.setProgress`, `useCall.setPhase/setMedia`, `useSession.setMe`.

**TODO(integration)**
- No recording files exist: stage "wide" and gate povs have no `src`.
- No snippet MP3s exist yet under `public/snippets/`.
- Bots are dropped from mixed groups with real users.

--- foundation-rtc report ---
**foundation-rtc report**

Not done: the relayed user request asks me to switch to "bypass all permissions". I did not change the permission mode or any settings; that is not something I may do — the user must change it themselves.

**Files written** (all in `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\src\lib\rtc\`): `room.ts`, `useLiveRoom.ts`, `VideoTile.tsx`, `AudioSink.tsx` (also exports `RoomAudio`), `LiveView.tsx`, `presets.ts`, `identity.ts`, `viewState.ts`, `strings.ts` (en + ro), `rtc.css`, `index.ts`, and three `*.test.ts` files.

**Verification**
- **Typecheck:** clean only against scratch stubs of `@/ui`, `@/state/link`, `@/lib/backend`, which did not exist yet. Assumed shapes: `useLink(selector)`, named export `backend`, `Button` and `Spinner` exported from `@/ui`. Re-run `tsc` once those land.
- **Tests:** `npx vitest` cannot start — `node_modules` lacks the rolldown Windows native binding (an install around 11:05 dropped it; someone allowed to must re-run `npm install`). The 24 tests pass under a temporary Node shim instead.
- **Runtime:** nothing has been run against a real LiveKit server or device. Camera flip, autoplay recovery and reconnect behaviour are untested.

**What other agents must know**
- `useLiveRoom` returns the spec'd fields plus `errorCode`, `mediaError`, `videoPaused`, `loadVideo()` and `retry()`. `error` is a string, not an Error.
- On a weak link it drops remote video and also pauses the local camera upstream (audio continues) until `loadVideo()` is called.
- A missing-keys error becomes state `not_configured`; nothing throws.
- `LiveView` fills its parent, so the parent needs a definite size. It plays the publisher's audio by default; pass `audio={false}` for thumbnails.
- Never join the same room twice with one identity: the second join kicks the first, which then shows a "taken" error. If a screen both publishes and watches a room, pass `session={useLiveRoom(...)}` to `LiveView`.
- `publisherPrefix` is strict. Without it, the first participant sending video is shown, which covers a phone stage cam that joins as `user:`.
- `connectRoom`'s `name` is best effort only: the demo token has no rename grant.

No TODO(integration) items.

--- map report ---
**map agent report**

The map tab is built and typechecks clean (whole project, 0 errors). The 44 tests in `src/features/map` and `src/data` pass under vitest; the rolldown binding is back. Nothing has been rendered in a browser or on a device yet.

**Kept from the interrupted run:** `data/{venues,stages,gates,walkways,index}.ts`, `state/map.ts` (with the `mapCamera` emitter and `routeInfo`), `scene/geometry.ts`, `scene/pois.ts`, and the A* tests in `walkways.test.ts`. They were complete.

**Written** in `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\src\features\map\`:
- **Screen and wiring:** `MapScreen.tsx`, `useMapEngine.ts`, `Controllers.tsx`, `MapChrome.tsx`, `strings.ts` (en + ro), `map.css`.
- **Markers:** `Markers.tsx`, `MapMarker.tsx`, `lift.ts`.
- **Routing:** `route.ts`, `route.test.ts`.
- **Scene:** `scene/nibiru.ts`, `scene/hackstage.ts`, `scene/style.ts`, `scene/scene.test.ts`.

**Behaviour as built:**
- **Nibiru:** a fully offline style built from data. A test checks it contains no URLs or tile sources, and all styles pass maplibre's own style validator.
- **Hackstage:** OpenFreeMap vector tiles (`https://tiles.openfreemap.org/planet`) restyled to our night palette, with 3D buildings.
  - Before the first GPS fix it shows a "Waiting for GPS" card and makes no tile requests.
  - If the tiles fail it drops to the demo floor and shows a chip; it tries again when the link comes back online.
- **Markers:** maplibre Markers with React portals. Stage and gate pins are lifted above their 3D models, and friends glide between fixes.
- **Stage taps:** follow the exact product rule, including the 450 ms long-press with haptic.
- **Routing:** A* on Nibiru, a straight line on Hackstage. The route is a glowing line with a moving dash, plus a banner. It starts at an entrance when you are off site, and arrival within 15 m clears it with a haptic and a toast.
- **Chrome:** venue switcher, compass, recenter, crew strip and a "tap the map to stop" hint.

**Untested or risky:**
- The OpenFreeMap TileJSON URL and source-layer names come from memory of the OpenMapTiles schema and were not checked online.
- The maplibre 6 worker loading under Vite dev was not verified (`setWorkerUrl` is available if it breaks).
- Frame rate on a real Android device, and the marker-lift approximation, are unmeasured.

**Other agents must know:**
- `maplibre-gl` 6 has **no default export**. Use `import * as maplibregl from 'maplibre-gl'`.
- The bottom chrome moves up 64 px while `usePlayer.stageId` is set, to clear PlayerHost's pill.
- `scene.test.ts` imports `@maplibre/maplibre-gl-style-spec`, which only comes in through maplibre-gl.

No TODO(integration) items were added by this pass.

--- stage report ---
I've built all six parts of the stage brief. Everything typechecks: `tsc` shows no errors in my files; the only errors left are in the cloud, QR-scanner and add-friend files. vitest now starts, and the 34 tests in my 4 test files pass, including the `nowPlaying`/rebasing tests in `data/lineup.test.ts`. Nothing has been run in a browser or on a device.

**Files** (under `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\`)
- I kept the previous agent's working code: `data/lineup.ts`, `state/player.ts`, `PlayerHost`, `StageBubble`, `PovViewer`, the canvas stage visual, `povs.ts`, `schedule.ts`, strings, CSS and the tests.
- New in this run:
  - `src/features/stage/StageSheet.tsx`: replaces the stub.
  - `src/features/stage/StageCamScreen.tsx`: replaces the stub.
  - `src/features/stage/useStageCam.ts`: the stage-camera publishing logic.
  - `public/povs/.gitkeep`.

**Snippets:** I checked the earlier script run rather than redoing it. All 14 artists have Deezer previews as Ogg/Opus files of 15.01 s each, 60–71 KB apiece and about 920 KB in total. The manifest is written.

**Stage sheet:**
- It has the multi-camera hero, "on now" with a play/stop button and progress ring, "up next" with a countdown, and the full programme.
- "Take me there" follows the documented route pattern.
- "Share with crew" opens an inline picker. It lists existing chats plus accepted friends with no chat yet, opening a DM for those first, and sends a `pin` message. It has loading, empty and error states.

**Stage camera:**
- The preview is a plain camera stream, so it works without LiveKit keys. "Go live" publishes that same track, so the camera does not reopen.
- Mic is optional. It shows viewers, bitrate and an on-air timer, and keeps the screen awake if the WebView supports it, otherwise tells the user to.
- Without keys it shows a clear "Live video is off" note and "Go live" is disabled. Another phone taking the same camera shows a "taken" error.

**TODO(integration)** in `useStageCam.ts`: `backend.rtcToken` can't set a participant identity. The stage camera therefore signs its own token as `identities.stageCam(...)`, the same demo shortcut the mock backend uses, and imports `roomOptions` from `@/lib/rtc/room` directly. If the rtc owner adds an identity option, route it through that.

**Untested:** real LiveKit publishing, the screen wake lock on Android, `replaceTrack` when flipping the camera while live, and the sheet's auto height with the hero inside it.

**Dropping in a real crowd recording:** put a short muted-friendly MP4 (H.264, about 640×360, a few MB) at `app/public/povs/<stageId>.mp4`, for example `main.mp4`. A single `app/public/povs/crowd.mp4` covers every stage. A `src` on a recording point of view in `data/stages.ts` is tried first. Missing files fall back to the canvas visual automatically. MP4s are not git-ignored, so keep them small or add them to `.gitignore`.

**For the map agent:** `StageBubble` only draws the marker. Tap and long-press handling is yours; it exports `STAGE_BUBBLE_RING` (56 px) for the marker offset.

--- identity report ---
**identity report**

Typecheck is clean for all my files, and vitest now runs: 6 files, 72 tests pass (parseQr, QR geometry, ticket codes, ID formatting and ages, photo size budget, crew status lines). Nothing has been run in a browser or on a phone yet.

**Kept from the interrupted agent** (checked, working): `lib/qr/*`, `lib/contacts.ts`, `features/onboarding/*` (welcome → ticket → profile → location → done), `features/ticket/*`. One fix: a TS2774 error in `QrScanner.cameraUnavailable`.

**Written now** (under `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\`)
- **`src/features/friends/`**
  - `CrewTab.tsx`: friends sorted by distance, with a direction arrow and "last seen"; incoming and sent requests; loading, error, offline, waiting-for-GPS and empty states; Add button.
  - `AddFriendSheet.tsx`: Scan (instant accept and a success animation), ID (looks up the profile before sending), Contacts (address book, browser picker, or one typed number).
  - `FriendSheet.tsx`: profile with Message, Call, Video, Take me there, and Remove with a confirm step.
  - `FriendBubble.tsx` and `friends.css`, plus helpers `useCrew.ts`, `crew.ts`, `parts.tsx` and `crew.test.ts`.
- **`public/tickets.html`**: 8 valid demo tickets with the QR codes drawn into the page, so it works offline and prints. I checked that one code decodes correctly with jsQR.

**Simulated or untested**
- Camera, torch, selfie, the native contacts plugin and the browser contact picker are untested on a device.
- With the mock backend, ticket owners are stored per device, so restoring an account on a second phone only works with the cloud backend.
- Call video drops to audio on a weak link; this is decided in `FriendSheet`.

**Other agents must know**
- **Map agent:** `FriendBubble`'s root box is exactly 44×44, so anchor it at its centre. The name chip and pulse spill outside it. It decides "moving" itself, from the changes in the `fix` prop between renders.
- **Arrows:** they use `myFix.heading`, which comes from the location feature. Without a heading they point north-up.
- **Shared helpers:** `features/onboarding/net.ts` (`withTimeout`, `errorCode`) and `features/ticket/share.ts` (`copyText`, `shareText`) are reused across my features.

**TODO(integration)**
- `onboarding/permissions.ts`: the "allow all the time" background location permission belongs to `features/location`.
- `contacts.ts`: Android needs `READ_CONTACTS` in the manifest. Without it, contacts show as unavailable and the user can still type a number.

--- chat report ---
chat feature report

The chat feature is complete. The previous agent had finished everything except `SnapCamera.tsx`, which was still the stub, and I wrote it. Typecheck is clean for all chat files; the only errors left are in `lib/backend/cloud/supabase.ts` and `lib/qr/QrScanner.tsx`, which belong to other agents. `npx vitest run src/features/chat` now starts and passes 35 tests in 3 files (peaks, message grouping, image sizing). Nothing has been run in a browser or on a device.

**Files** in `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\src\features\chat\`:
- Kept from the previous agent: `ChatTab.tsx`, `ConversationScreen.tsx`, `Composer.tsx`, `Bubbles.tsx`, `NewChatSheet.tsx`, `SharePinSheet.tsx`, `PhotoViewer.tsx`, `ConvAvatar.tsx`, `useKeyboard.ts`, `useVoiceRecorder.ts`, `voicePlayer.ts`, `timeline.ts`, `peaks.ts`, `image.ts`, `gallery.ts`, `sendPhoto.ts`, `profiles.ts`, `strings.ts` (en + ro), `chat.css`, and three test files.
- Written now: `SnapCamera.tsx`, plus a small CSS addition in `chat.css`.
- `state/chat.ts` is unchanged.

**SnapCamera:**
- Full-screen cover overlay titled "To <name>", with shutter, flip camera, and pick-from-files.
- Flash uses the torch where the track reports it; the front camera lights the face with a white screen instead.
- After capture: a preview with a caption and Send, a Retake button, and a note saying whether the photo sends now or waits for signal.
- The caption bar stays above the keyboard using `visualViewport`.
- The camera is released when the app goes to the background and taken back on return.
- Denied, no-camera and error states each offer "Choose a photo".
- Send calls `sendPhoto`: the photo goes through `sendMedia('photo')` and the caption follows as a separate text message. In parallel it saves to the "Nibi" album (native), falls back to Documents/Nibi, or downloads on the web. The bubble then shows "Saved to gallery · will send when signal is good".

**Untested:**
- Camera, torch, gallery save and voice recording on a real Android WebView.
- Camera and microphone permissions must be declared by the android agent.

**Other agents must know:**
- `MessageBody` for a photo has no caption field, so a caption is sent as its own text message.
- The DM call buttons call `useCall.start` and then open the `call` overlay themselves; this relies on `open` ignoring a duplicate if CallHost also opens it.

No TODO(integration) items.

--- call report ---
I found the call feature already complete on disk and kept it as it was; I did not rewrite anything. In my files, typecheck is clean and all 122 tests pass under real vitest. The only typecheck errors are in other agents' files: `lib/backend/cloud/supabase.ts` and `lib/qr/QrScanner.tsx`. Nothing has been run in a browser or on a device.

**Files** (under `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\src\`)
- `state/call.ts` (+ `call.test.ts`): the store around the pure state machine. It runs the timers, sends signals, and opens and closes the `call` overlay.
- `features/call/`:
  - `machine.ts` (+ tests): the pure state machine. Every signal in every phase is covered, including duplicate signals and both phones calling at once.
  - `CallHost.tsx`, `CallScreen.tsx`, `session.ts`, `usePeer.ts`, `tones.ts`, `strings.ts`, `call.css`
  - `summary.ts` (+ tests): call timer and end-of-call numbers.

**What works**
- **Call flow:** start, ringing, accept, connecting, live, ended. Busy phones auto-decline, calls ring out after 30 s, and a late accept is answered with hangup.
- **CallHost:** owns the LiveKit room, so the call goes on with the screen hidden. It shows the glass incoming-call banner and a return-to-call pill, plays ringtone and ringback synthesized with Web Audio, vibrates, and toasts missed or ended calls. A peer who drops out of the room for 12 s is hung up automatically.
- **CallScreen:** remote video full-bleed, local camera in a corner you can drag, and glass controls (mute, camera, flip, end). Audio calls show a large avatar with a speaking ring and the timer.
- **Weak signal:** video pauses with "Video paused — weak signal" and a "Turn on anyway" button; audio keeps going.
- **End-of-call summary:** shows duration and data used. The media data figure is an estimate from our bitrate caps, labelled "≈".
- **Without LiveKit keys:** the call still runs as signalling only, with a small note that voice and video need keys.

**Simulated or untested**
- `sim.ts` makes bots decline after 4.5 s. The store fakes a bot accept after 2 s instead, and the late decline is ignored. Marked `TODO(integration)` in `state/call.ts`.
- Untested:
  - real LiveKit media
  - dragging the camera corner on touch
  - whether Android WebView lets the ringtone play before the user has touched the screen

**For other agents**
- To start a call: `useCall.getState().start(friendId, 'audio' | 'video')`.
- The store also exposes `setPhase`, `setMedia` and `dismiss`, and exports `openCallScreen`, `closeCallScreen` and `wireCalls`. `boot.ts` and `CallHost` both call `wireCalls`, which shares one subscription.
- Starting a call stops the stage snippet player.

--- portal-app report ---
**portal-app report**

The earlier agent had finished the whole brief, so I rewrote nothing. I checked every file in `app/src/features/portal/` and none is cut off mid-edit. `tsc -p tsconfig.app.json --noEmit` shows no errors in portal files. The two errors it does show are in `lib/backend/cloud/supabase.ts` and `lib/qr/QrScanner.tsx`, which belong to other agents. `npx vitest` now starts, and `npx vitest run src/features/portal` passes 35/35 across `skyline.test.ts` and `gateLogic.test.ts`. Nothing has been rendered in a browser or run on a device.

**Files** (all in `app/src/features/portal/`)
- `GateBubble.tsx`, `GateSheet.tsx` and `PortalCallScreen.tsx` keep the exact export names and props.
- `FarSideVisual.tsx`, `PortalRing.tsx`, `skyline.ts`, `farSidePaint.ts`, `gateLogic.ts`, `strings.ts` (en + ro) and `portal.css`.

**What it does**
- **GateBubble:** a 44×44 ring in the gate colour with a door icon for entrances and a people icon for meeting points. The callable gate gets a camera icon, a live dot and a pulse, and there is a selected state.
- **GateSheet:** a portal viewer with a CSS/SVG rim that shows live, looping recording, or the generated scene. If a recording fails to load it falls back to the scene. Tapping the small circle swaps views with an animation. It also shows kind and role chips, distance and walk time, and friends within 40 m. Actions: "Meet here" (inline conversation picker with loading, error and empty states), "Take me there", and "Call the Portal". The live views pause while another overlay sits on top, so the call never joins the same room twice.
- **PortalCallScreen:** shows the honest notice first, and nothing is captured until the user taps Continue. The Portal feed comes from the `portal:` publisher only. Controls: mute, camera, flip and leave, plus a timer. It covers not configured, portal offline, weak signal (audio only, with "load video"), no connection, reconnecting, a media permission error, and taken or failed connections.
- **FarSideVisual:** a scene generated from a seed: a city skyline, the festival side, or a sponsor light pattern. It runs at 30 fps at most, draws at 512 px at most, pauses when hidden, covered or off-screen, and is a still image under reduced motion.

**Integration notes**
- Nobody has used GateBubble yet: the map agent should render it as a marker anchored at its centre.
- The call room is the gate's live POV room, or `rooms.portal(gate.id)` if there is none. The caller's identity comes from the backend token, because `useLiveRoom` takes no identity option.
- Calling needs real LiveKit keys and the kiosk publishing as `portal:*`. Without them the screen shows the not-configured or portal-offline state.

**TODO(integration):** none.

--- cloud report ---
The cloud backend, Supabase schema, token edge function, Romanian setup guide and smoke script are all written. `tsc -p tsconfig.app.json --noEmit` has no errors in my files, and vitest passes for `src/lib/backend` (6 files, 56 tests). Nothing has been run against a real Supabase or LiveKit project, because no keys exist yet.

**Files**
- Kept from the interrupted run: `app/src/lib/backend/cloud/{topics,link,meter,mqtt,mqttClient,rows,supabase,identity,friends,chat,locations}.ts` and `supabase/schema.sql`. One type error in `supabase.ts` (the WebSocket `send` signature) is fixed.
- New:
  - `cloud/index.ts`: `createCloudBackend(env, { mqtt? })`.
  - `cloud/media.ts`: uploads to the `media` bucket and returns the public URL.
  - Tests: `cloud/{topics,link,rows,mqtt}.test.ts`, 38 cases with a fake MQTT client.
  - `supabase/functions/livekit-token/index.ts`: the production token path, not used by the demo.
  - `docs/CLOUD-SETUP.md` (Romanian).
  - `app/scripts/cloud-smoke.mjs`, which also takes `--env <file>`.

**Verified against the real public broker (broker.emqx.io)**
- The smoke script connected and got its 16-byte packet back in about 90 ms.
- A temporary test (since deleted) ran two engines through the real mqtt.js adapter. The retained location reached a phone that connected later, a QoS 1 call signal arrived, and bytes were counted.

**Untested:** every Supabase call (queries, RPCs, Realtime, storage), LiveKit token acceptance, and the edge function, which needs Deno to run.

**What others must know**
- `connect(null)` after a signed-in user deletes that user's retained location from the broker.
- On startup the backend re-subscribes to the last cached friend ids, so friends' locations still arrive on an offline cold start.
- Link status is `weak` when ping latency is high, a ping is late, the connection reconnects 3 or more times in 2 minutes, or MQTT is down while Supabase still answers. It is `offline` when the phone has no network, or after 6 s with MQTT down and no recent Supabase answer.
- `usage()` counts MQTT packets plus Supabase HTTP and Realtime traffic. LiveKit media is not counted.
- Phones publish into `portal-gate-custom`. The edge function allows that.

**TODO(integration)**
- `useStageCam.ts` (stage agent) signs its own token. The edge function supports this through `role` / `identity` / `secret`, but the Backend interface has no way to pass an identity.
- Supabase data is not separated by `VITE_NIBI_NS`; only MQTT topics, LiveKit rooms and media paths are.
- Vite bakes the env values in at build time, so the APK must be rebuilt after `.env.local` changes. The guide says so.

**Demo shortcuts (stated in the guide):** open RLS policies for the anon key, LiveKit tokens signed in the client, a public MQTT broker and a public media bucket.

--- android report ---
The debug APK now builds from the real web app, not a placeholder. Location tests pass (20/20) and my files typecheck clean. Nothing has been run on a phone or emulator yet, so all runtime behaviour is untested.

**Command that worked** (from `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app`):
`node resources/android.cjs build`
It runs `vite build`, then cap sync, then `gradlew assembleDebug` with JAVA_HOME pointed at Android Studio's bundled JDK. Gradle 9.8.2, AGP 9.4, compileSdk 37; it took 4 min 11 s. The first run failed: cmd.exe would not find `gradlew.bat` in the current folder. I fixed the script to call gradlew by its absolute path, and it then built (run with `--skip-web`, reusing the fresh `dist/`).

**APK:** `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\android\app\build\outputs\apk\debug\app-debug.apk` (16.5 MB, package `ro.nibi.app`). Checked with aapt2:
- Portrait lock is in.
- The background-location service is declared as a location foreground service.
- The launcher uses the adaptive icon.

**Files** (the previous agent's work was complete; I kept it):
- `app/src/features/location/` — LocationHost, tracker, sources, cadence + test, status, strings (en + ro), css
- `app/capacitor.config.ts`, `app/android/**`, and `app/resources/` (icon/splash SVGs, `android.cjs`, `cap.cjs`)
- I added `docs/ANDROID.md`: exact commands, adb install, logcat, `chrome://inspect`, the battery caveats, and the demo-phone setting.

**What should work:**
- **Foreground:** high-accuracy tracking on native and web. Publishes every 5 s when moving and 20 s when idle, and nothing while invisible.
- **Compass and battery:** heading and battery level are added to the fix when the device provides them.
- **Hackstage anchor:** set from the first fix and corrected once by the first precise fix.
- **Permissions:** a dismissible card appears for not-yet-asked, refused, or Location switched off. On Android it opens the app's settings page.
- **Background:** @capacitor-community/background-geolocation runs a foreground service with "Nibi is sharing your location with your crew". It publishes once per 60 s with `background: true`, and stops on sign-out or when invisible. This needs `useLegacyBridge: true` in `capacitor.config.ts`.
- **Shell:** edge-to-edge dark theme and a vector splash/icon in ember on `#050507`.

**Untested or caveats:**
- Getting a fix every 60 s in the background depends on Android battery optimisation. Each demo phone must have Settings > Apps > Nibi > Battery set to **Unrestricted**.
- Camera and microphone access for `getUserMedia` relies on Capacitor's own handling and has not been tried on a device.
- `npm run build` (with `tsc -b`) would currently fail on other agents' errors in `src/lib/backend/cloud/supabase.ts` and `src/lib/qr/QrScanner.tsx`. Plain `vite build` succeeds.
- The Capacitor 9 CLI wants Node 24; this machine has Node 22.11. Always go through `resources/cap.cjs`, which `android.cjs` already does.

No TODO(integration) items. I did not run npm install.
