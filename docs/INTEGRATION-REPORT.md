# Integration report (Claude 1 swarm)

## Integrator

**Integrator report**

All four checks pass: typecheck, tests, the build and the debug APK. Nothing has been run on a phone, an emulator or a browser, so every runtime claim below comes from the code and the agent reports.

**Results**
- **Typecheck:** `tsc -p tsconfig.app.json --noEmit` shows 0 errors. The `supabase.ts` and `QrScanner.tsx` errors the agents mentioned were already fixed when I started.
- **Tests:** `npx vitest run` passes 41 files, 484 tests.
- **Build:** `npm run build` (with `tsc -b`) succeeds.
  - Main chunk: 2,392.6 kB (693.5 kB gzip).
  - `cloud`: 585 kB, only loaded when keys are set.
  - `jsQR`: 130 kB, now loaded only when needed.
  - `esm-*`: 223 kB, another split-off chunk.
- **APK:** built with `node resources/android.cjs build --skip-web` (it runs cap sync, then gradle with JAVA_HOME set to the Android Studio JBR). `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\android\app\build\outputs\apk\debug\app-debug.apk`, 17.3 MB (18,104,161 bytes). I checked that it contains the new bundle.

**What I fixed**
1. **Demo friends now answer calls.** `lib/backend/sim.ts` used to decline every call after 4.5 s, and `state/call.ts` faked an answer to cover it. The sim now picks up after 2 s (`BOT_ANSWER_MS`) unless the caller hangs up first. I removed the fake answer from the call store and updated `call.test.ts` and `sim.test.ts`, adding a test for hanging up before the bot answers.
2. **Contract change in `shared/contracts.ts`:** `Backend.rtcToken` now takes optional `identity` and `name`. The mock and cloud backends implement it, and `features/stage/useStageCam.ts` now gets its token through `backend.rtcToken` instead of signing its own. The change is backwards compatible and logged in `docs/HANDOFF.md` under "Contract changes".
3. **`lib/qr/QrScanner.tsx`:** the jsQR decoder is only a fallback, so it now loads on first use instead of at startup.
4. **Other TODO(integration) items:** the rest described fallbacks that already exist, or a permission that is not needed, so I replaced them with accurate comments. These are the missing recordings in `data/stages.ts` and `data/gates.ts`, the background location permission in `onboarding/permissions.ts`, and demo friends in mixed groups in `sim.ts`. No TODO(integration) comments remain.

**Wiring check (by reading the code)**
- App.tsx mounts every fixed entry point: all 4 tabs, 3 hosts and 10 overlays, with no stubs left.
- These flows are connected: stage tap → snippet → second tap or long-press → stage sheet → take me there → route; gate → sheet → call the Portal; friend bubble → friend sheet → message, call or route; chat pin → route; settings → stage camera; invisible mode stops publishing; the demo crowd switch restarts the simulated friends.

**Still not working or untested**
- The main chunk is still 2.4 MB. maplibre is on the home screen, and livekit is loaded by CallHost, which is always mounted, so neither can be split off cheaply.
- Nothing has been tested against real LiveKit or Supabase servers, and camera, contacts and background GPS have not been tried on a device.
- Demo friends who answer a call never join the media room, so the call is signalling only.
- Demo friends are left out of groups that include real people.
- No crowd or gate recordings are bundled, so the stage and gate viewers show generated scenes.
- After any `.env.local` change the APK has to be rebuilt.

## Fixer

Fixer report: all 32 findings handled (31 fixed, 1 fixed in part). Typecheck, tests, build and debug APK all pass.

**Findings**
1. chat catch-up cursor — fixed. Only a full catch-up moves the cursor; the window is snapshotted before any await; rows are fetched in pages and go out through onMessage.
2. Camera still open under a call — fixed (call.ts). Accepting or starting a call first closes camera, stageCam, addFriend and portalCall.
3. Stage-cam flip — fixed. The old stream stops before getUserMedia; on air it uses replaceTrack.
4. Stage audio under a call — fixed. A `covered` flag turns off PovViewer/LiveView audio and connection.
5. Friend route venue — fixed. New `venueAt()` in data/venues.ts.
6. nibi:// deep links — fixed. New `src/lib/deepLinks.ts` (appUrlOpen + getLaunchUrl); TicketStep picks up ticket links.
7. Violet map (blocker) — fixed. Neutral graphite in nibiru, style, hackstage, pois and map.css.
8. Marker label blur — fixed.
9. Share picker height animation — fixed. Sheet measuring is also limited to one per frame.
10. POV tiles — fixed (motion `layout`).
11. Gate POV swap — fixed (transform).
12. Map bottom chrome — fixed (transform).
13. Call pill over the link chip — fixed. Pill right-aligned; chip hidden while it shows.
14. Friend action labels — fixed (short label, footnote, 2-line wrap).
15. Stage actions — fixed (`1fr auto` + IconButton; snippet button no longer ember).
16. Far-away chip — fixed (status and action split).
17. Crew strip — fixed. Kept bespoke 11/13: `t-caption` is uppercase.
18. Squircle — fixed.
19. Chat list margins — fixed (unpadded Screen, `--row-inset`).
20. Durable location row — fixed (10 min while MQTT is up, 60 s while down).
21. GPS — fixed. Foreground watcher stops off screen; background uses a 15 m distance filter plus a low-power heartbeat. The plugin still runs native GPS at 1 Hz; that is hard-coded and not patched.
22. MQTT backoff — fixed (resets only after 60 s up; recovery at most once per minute).
23. Media upload loop — fixed (4→60 s backoff; media parks after 4 tries until the link changes).
24. Live viewers download everything — fixed (identity/audio subscribe filter).
25. Background radio — fixed (RTT ping off when hidden; Realtime channels paused and resumed with catch-up).
26. Data meter — fixed (LiveKit stats, Resource Timing, reset per launch, honest copy). Some cross-origin sizes may read 0.
27. Jitter — fixed (LiveKit and Supabase).
28. Weak-link camera — fixed (not captured unless the plan allows).
29. Route animation — fixed (10 s, paused when covered or hidden).
30. Sign-out location row — fixed (row deleted).
31. Low layer first — fixed in code (4 s ramp). ARCHITECTURE.md is not mine to edit, so principle 4 still needs rewording by the lead.
32. 16-byte claim — reworded in Settings and onboarding; ARCHITECTURE.md has the same wording and also needs a lead edit.

**Results**
- `tsc -p tsconfig.app.json --noEmit`: 0 errors.
- `vitest run`: 42 files, 491 tests passed. New tests: offline backoff, subscribe ramp/filter, jitter, `usageSink.test.ts`. A Windows worker-kill (EPERM) warning appears after the run.
- `npm run build`: OK (index chunk 2.40 MB).
- `node resources/android.cjs build`: synced, BUILD SUCCESSFUL, APK 17.5 MB at `C:\Users\Anto\Desktop\Castigatorii-Hackstageai\app\android\app\build\outputs\apk\debug\app-debug.apk`.
- Nothing was tested on a device.

## Review findings (raw)

- **major** [correctness] `app/src/lib/backend/cloud/chat.ts`:147 - Catch-up after a reconnect skips the messages that arrived while the phone was offline
- **minor** [correctness] `app/src/features/chat/SnapCamera.tsx`:96 - Answering a video call while SnapCamera, a QR scanner or the stage cam is open leaves two cameras open
- **minor** [correctness] `app/src/features/stage/useStageCam.ts`:131 - Stage-cam flip asks for the second camera before releasing the first
- **minor** [correctness] `app/src/features/stage/PovViewer.tsx`:156 - Stage live audio keeps playing under a call screen opened over the StageSheet
- **minor** [correctness] `app/src/features/friends/FriendSheet.tsx`:122 - 'Take me there' to a friend does not switch to the venue the friend is in
- **minor** [correctness] `app/src/state/ui.ts`:133 - nibi:// deep links are declared in the manifest but never handled
- **blocker** [design] `app/src/features/map/scene/nibiru.ts`:14 - The home-screen map is indigo/violet, which is the 'purple-on-black AI look' the design system rules out
- **major** [design] `app/src/features/portal/GateBubble.tsx`:40 - Every gate and friend label on the map runs its own backdrop-filter over the live WebGL canvas
- **major** [design] `app/src/features/stage/StageSheet.tsx`:342 - The share picker animates height 0→auto inside an auto-height glass sheet, re-rendering and re-springing the sheet on every frame
- **major** [design] `app/src/features/stage/PovViewer.tsx`:152 - Swapping stage camera views animates width, height and borderRadius of tiles that hold live video and canvas
- **major** [design] `app/src/features/portal/portal.css`:127 - The gate POV swap transitions left, top, width and height for 480 ms
- **major** [design] `app/src/features/map/map.css`:219 - The map's bottom chrome transitions `bottom` with an overshoot curve whenever a snippet starts or stops
- **major** [design] `app/src/features/call/call.css`:83 - The return-to-call pill is centred in the chrome row and covers the link-status chip on common phone widths
- **minor** [design] `app/src/features/friends/friends.css`:388 - Friend-sheet action labels are cut to one line in about 76px, so 'Take me there' and the 'no position yet' reason get truncated
- **minor** [design] `app/src/features/stage/stage.css`:383 - The stage sheet's two actions are equal width, so both labels truncate and the primary action does not stand out
- **minor** [design] `app/src/features/map/MapChrome.tsx`:113 - The 'far away' chip puts its call to action at the end of one truncated line, so the part you tap is cut off
- **minor** [design] `app/src/features/map/map.css`:304 - Crew-strip text is 10-11px and truncates the Romanian 'no location' state
- **minor** [design] `app/src/features/friends/friends.css`:354 - `corner-shape: squircle` is applied without @supports and without the 1.3× radius used everywhere else
- **minor** [design] `app/src/features/chat/chat.css`:10 - The chat list uses negative margins to undo the Screen body's padding and then re-adds it per row
- **major** [weak-signal] `app/src/lib/backend/cloud/locations.ts`:51 - Every location ping is also sent as a JSON HTTPS upsert to Supabase, so it is not 16 bytes
- **major** [weak-signal] `app/src/features/location/sources.ts`:257 - GPS runs at high accuracy every second, twice, for a 60 s background ping, and the foreground watcher keeps running after the app is backgrounded or invisible
- **major** [weak-signal] `app/src/lib/backend/cloud/mqtt.ts`:332 - A flapping link reconnects about every second forever, because every reconnect resets the backoff and triggers a burst of resubscribes and HTTP refetches
- **major** [weak-signal] `app/src/state/chat.ts`:276 - A failed photo or voice upload is retried every 4 s with no backoff and no attempt limit, re-uploading the whole file each time
- **major** [weak-signal] `app/src/lib/rtc/room.ts`:222 - Live viewers download every participant's audio (and video when online), including silent thumbnails and other Portal callers
- **major** [weak-signal] `app/src/lib/backend/cloud/mqtt.ts`:142 - With the app closed the radio wakes about every 12-15 s, not once a minute: MQTT pings every 30 s plus Supabase Realtime heartbeats every 25 s
- **major** [weak-signal] `app/src/features/settings/strings.ts`:21 - The data-used counter is not honest: it leaves out all media and map tiles, and it says 'this session' while counting since install
- **minor** [weak-signal] `app/src/lib/rtc/useLiveRoom.ts`:245 - The LiveKit room reconnect loop and the Supabase Realtime reconnects use fixed delays with no jitter
- **minor** [weak-signal] `app/src/lib/rtc/useLiveRoom.ts`:391 - A video call started on a weak link publishes the camera first and pauses it afterwards
- **minor** [weak-signal] `app/src/features/map/Controllers.tsx`:253 - The route animation forces a full 3D map repaint every 60 ms for as long as a route is active
- **minor** [weak-signal] `app/src/lib/backend/cloud/index.ts`:142 - Sign-out clears the retained MQTT location but leaves the durable Supabase location row
- **minor** [weak-signal] `app/src/lib/rtc/presets.ts`:46 - ARCHITECTURE principle 4 says 'lowest layer first', but online viewers start at the top layer
