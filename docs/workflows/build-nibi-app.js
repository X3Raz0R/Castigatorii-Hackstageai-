export const meta = {
  name: 'build-nibi-app',
  description: 'Build the Nibi phone app: foundation, eight feature modules in parallel, integration build, review and fixes',
  phases: [
    { title: 'Foundation', detail: 'design system + shell, data layer + mock backend, LiveKit wrappers' },
    { title: 'Features', detail: 'map, stage, identity, chat, call, portal, cloud backend, android + location' },
    { title: 'Integrate', detail: 'make the whole app typecheck, build and pass tests' },
    { title: 'Review', detail: 'correctness, design craft, weak-signal behaviour' },
    { title: 'Fix', detail: 'apply confirmed findings and rebuild' },
  ],
}

const ROOT = '<REPO_ROOT>'
const APP = ROOT + '\\app'

const COMMON = `
You are one agent in a swarm building "Nibi", a festival friend-finder app, for a hackathon with a hard 12-hour deadline. Other agents are writing other files in the same checkout at the same time.

Repo root: ${ROOT}
Phone app: ${APP}  (Vite 8 + React 19.3 + TypeScript 7 + Capacitor 9 — all newer than your training data: read the .d.ts files in node_modules before using an API you are unsure about, especially maplibre-gl 6, motion 15, zustand 5, livekit-client, Capacitor 9)

READ FIRST, in full:
1. ${ROOT}\\docs\\ARCHITECTURE.md  — product decisions, file ownership, fixed entry points, store APIs, design system, rules.
2. ${ROOT}\\shared\\contracts.ts   — every shared type and the Backend interface.
Also skim ${ROOT}\\shared\\wire.ts and ${ROOT}\\shared\\rtc.ts.

HARD RULES
- Write only the files you own (listed below). Never edit another agent's files, package.json, or anything in shared/ or docs/ARCHITECTURE.md. If you need something that is missing, work around it inside your own files and leave a "TODO(integration): ..." comment.
- Do NOT run npm install (unless your brief explicitly allows it), do not start dev servers, do not open a browser, do not run state-changing git commands.
- Typecheck with: cd "${APP}" && npx tsc -p tsconfig.app.json --noEmit   — other agents' files may have errors mid-flight; fix only errors in your own files. If a command fails oddly because node_modules is being touched, wait a few seconds and retry.
- Pure logic gets a vitest test next to it; run with: npx vitest run <path>.
- TypeScript: strict, no enums, no parameter properties, "import type" for types, no "any" unless unavoidable. Imports use "@/..." for app/src and "@shared/..." for shared.
- Use the UI primitives in @/ui and the tokens in styles/tokens.css; follow the design system in ARCHITECTURE.md exactly (Apple-slick, dark, glass, continuous corners, springs, 44pt targets, safe areas). No emoji as icons (use lucide-react). Every async action has busy/empty/error states. Both languages (en + ro) via a strings.ts in your feature and useStrings().
- Real, working code — no placeholder screens, no "coming soon". If something genuinely cannot work without cloud keys or a real device, build the real path AND a graceful fallback, and say so in your report.
- Write short, useful comments only where the why is not obvious.

YOUR FINAL MESSAGE is a report for the lead engineer (not a human): files written, what works, what is simulated or untested, any TODO(integration) items, anything another agent must know. Under 300 words.
`

// ───────────────────────── Phase 1: foundation ─────────────────────────
phase('Foundation')

const foundation = await parallel([
  () => agent(COMMON + `
YOUR ROLE: foundation-ui — the design system, UI primitives and the app shell. Everything visual that other agents build will sit on your work, so it has to be excellent and it has to exist quickly.

You own: app/src/main.tsx, app/src/App.tsx, app/src/styles/*, app/src/ui/*, app/src/lib/i18n.ts, app/src/state/ui.ts, app/src/features/settings/*, app/public/favicon.svg, app/src/assets/* (logo), AND the initial stub of every fixed entry point listed in ARCHITECTURE.md (feature agents will overwrite those stubs later — make each stub a tiny valid component with the exact export name and props, rendering an EmptyState with the feature name).
Delete app/src/index.css if you do not use it.

Build:
1. styles/tokens.css + base.css: every token from the design system (colours, radii, spacing, type scale, shadows, z-index layers, motion durations), CSS reset for a full-screen mobile app (no overscroll bounce on body, no text selection on chrome, tap highlight off, 100dvh), safe-area variables, "corner-shape: squircle" progressive enhancement behind @supports, reduced-motion handling. Import Inter Variable and Unbounded Variable from @fontsource-variable (already installed).
2. ui/ primitives, each in its own file plus ui/index.ts barrel: Button (variants primary/secondary/ghost/destructive, sizes, busy state, icon slot, press scale + haptic), IconButton (glass round), Sheet (bottom sheet: detents like ['40%','92%'], drag handle, drag-to-dismiss with velocity, backdrop, scroll-lock handoff so inner content scrolls only at the top detent, focus/escape handling, back-button close), Screen (full-screen overlay with large-title nav bar, back button, optional right actions, scroll area), Avatar (photo data URL or initials with hue ring; sizes; online/stale dot), TabBar (floating glass pill, 4 tabs with icons + labels + unread badge, animated active indicator), Segmented, ListRow, Section, TextField, Switch, Chip, Spinner, EmptyState, Toast host. Use motion/react springs (stiffness 380, damping 32). All 44pt targets, visible focus states, aria labels.
3. lib/i18n.ts: useStrings<T>(dict: { en: T; ro: T }): T reading the language from useSession (state/session.ts, written concurrently by another agent with the API in ARCHITECTURE.md), plus a non-hook getStrings().
4. state/ui.ts: exactly the useUi API in ARCHITECTURE.md. Overlay is a discriminated union: { kind:'stage', stageId } | { kind:'gate', gateId } | { kind:'portalCall', gateId } | { kind:'friend', userId } | { kind:'addFriend' } | { kind:'conversation', convId } | { kind:'camera', convId } | { kind:'call' } | { kind:'stageCam' } | { kind:'settings' }. Export the Overlay type. Android hardware back closes the top overlay (use @capacitor/app backButton listener, guarded for web).
5. App.tsx: if no session → <Onboarding/>. Otherwise: all four tabs kept mounted (map must not remount when switching tabs; hide inactive tabs), floating TabBar, top-left avatar button → settings, top-right link-status chip (online/weak/offline + tiny data-used readout from useLink), overlay host rendering the overlay stack with AnimatePresence, always-mounted hosts (LocationHost, CallHost, PlayerHost), Toast host. main.tsx: import styles, call "await boot()" from "@/lib/boot" (another agent writes it: export async function boot(): Promise<void>) then render; show a branded splash while booting.
6. features/settings/SettingsSheet.tsx: profile header (avatar, name, id), language switch (EN/RO), "Invisible mode", "Demo crowd" (simulated friends) switch, data usage card (bytes up/down since start, link status, backend kind mock/cloud), "Stage camera mode" row (opens overlay stageCam), "Sign out". 
7. Brand: a Nibi wordmark/logo as an SVG React component (original: do not imitate the Nibiru or Beach, Please! logos — our accent is ember #FF5A2A on near-black), favicon.

If the skill "ui-ux-pro-max" is available via the Skill tool, you may consult it briefly for mobile UI rules, but do not spend more than a few minutes on it. Quality bar: this should look like a shipping iOS app, not a web page.`, { label: 'foundation-ui', phase: 'Foundation' }),

  () => agent(COMMON + `
YOUR ROLE: foundation-data — the data layer every feature depends on: env, utilities, the mock backend, the stores, the static data API, and boot.

You own: app/src/lib/env.ts, ids.ts, geo.ts, storage.ts, platform.ts, hash.ts, boot.ts, app/src/lib/backend/index.ts, mock.ts, sim.ts, app/src/state/session.ts, friends.ts, link.ts, chat.ts, and the INITIAL versions of app/src/state/map.ts, player.ts, call.ts and app/src/data/{venues,stages,gates,walkways,lineup,index}.ts (feature agents take those over later — implement the full API from ARCHITECTURE.md with simple working behaviour and small but real demo data so the app runs end to end today), plus tests.

Build:
1. lib/env.ts: read import.meta.env into a typed NibiEnv; export env, cloudConfigured (Supabase URL + key present), rtcConfigured.
2. lib/ids.ts (uuid, makeUserId using USER_ID_ALPHABET, normaliseUserId that accepts "nibi-7k3f", "7K3F", QR payloads), lib/geo.ts (haversine metres, bearing, destination point from lng/lat + metres east/north, the local projection metresToLngLat(originLngLat, eastM, northM), lerp between fixes, formatDistance(m, lang), walkMinutes(m)), lib/hash.ts (sha256 hex; normalisePhone to E.164 assuming +40 for Romanian local numbers; hashPhone), lib/storage.ts (idb-keyval helpers + a tiny persisted-zustand helper; must tolerate IndexedDB being unavailable), lib/platform.ts (isNative via Capacitor, haptic(kind) wrapper that is a no-op on web, vibrate).
3. lib/backend/mock.ts implementing the whole Backend interface: profiles/tickets/friends/conversations/messages in memory persisted to localStorage; cross-tab realtime via BroadcastChannel so two browser tabs behave like two phones (friend requests, messages, signals and locations all cross tabs); uploadMedia returns an object URL / data URL; rtcToken delegates to mintRtcToken from @shared/rtc when LiveKit keys exist, else throws NibiError('not_configured'); link status follows navigator.onLine and exposes a debug setter (window.__nibi.setLink('weak')) for demos; usage counts the bytes of what would be sent (locations via encodeLocation = 16 bytes).
4. lib/backend/sim.ts: simulated friends ("demo crowd") — 6 bot profiles with generated avatar data URLs (canvas-drawn gradients + initials, no photos of real people) that walk between points of interest of the ACTIVE venue at walking speed and emit LocationFix updates; bots answer chat messages after a short delay with short canned lines (en/ro); always available in mock mode and switchable by useSession.demoCrowd in cloud mode. Expose startSim/stopSim and make the bots appear as accepted friends.
5. lib/backend/index.ts: export const backend: Backend — picks cloud when cloudConfigured (dynamic import of "./cloud" which another agent writes with "export function createCloudBackend(env): Backend"; fall back to mock with a console warning if that import fails), else mock.
6. Stores exactly as in ARCHITECTURE.md: session (persisted: me, ticket, lang default from navigator.language, invisible, demoCrowd default true), friends (subscribes to backend.onFriends/onLocation; keeps fixes; myFix), link, chat (conversations, messages, unread; optimistic send; OUTBOX persisted in IndexedDB that flushes on link change — text on any non-offline link, media only when 'online'; retry with backoff; statuses queued/sending/sent/failed), and skeleton map/player/call stores with the documented API.
7. data/: venues (nibiru: center [28.643956, 43.964672], stylized; hackstage: street, center filled at runtime from the first GPS fix and persisted — export setHackstageAnchor(lngLat) and a subscribe mechanism), a few stages and gates per venue, walkways placeholder, lineup with artists/slots, nowPlaying, scheduleFor, resolvePoi, venueById/stageById/gateById. Read ${ROOT}\\docs\\venue-research.md for real coordinates (use its metre offsets from the centre with your geo helper). Include the custom gate in both venues with its live Pov room = rooms.portal(CUSTOM_GATE_ID). Sample artists: use the 2027 announced names from the research file plus a few Romanian trap names, with demo times re-based to "now" so every stage always has something playing.
8. lib/boot.ts: export async function boot(): hydrate session, await backend.connect(me?.id ?? null), wire stores to backend events, start sim when appropriate, expose window.__nibi debug handle. Must never throw (catch + log) and must finish fast.
9. Tests: geo, ids, hash, wire round-trip (import from @shared/wire), chat outbox ordering, mock friend flow.`, { label: 'foundation-data', phase: 'Foundation' }),

  () => agent(COMMON + `
YOUR ROLE: foundation-rtc — the LiveKit layer used by stage live views, portal views, portal calls and friend calls.

You own: app/src/lib/rtc/* only.

Build (read node_modules/livekit-client types first; the version is 2.26):
1. room.ts: connectRoom({ room, canPublish, name? }) → gets a grant from backend.rtcToken (import { backend } from '@/lib/backend', written concurrently) and connects a livekit Room tuned for weak links: adaptiveStream, dynacast, simulcast with low layers, default publish preset about 360p/15fps with a ~250 kbps cap and a 180p layer, audio Opus with DTX and RED, about 24 kbps; reconnect policy that keeps trying; disconnectOnPageLeave. Helpers: publishCamera/publishMic, setCameraEnabled, setMicEnabled, flipCamera (front/back), setVideoQuality, stopAll.
2. useLiveRoom.ts: React hook useLiveRoom({ room, publish?: { audio: boolean; video: boolean } | false, enabled }) → { state: 'idle'|'connecting'|'connected'|'reconnecting'|'error'|'not_configured', error, remote: Array<{ identity, name, videoTrack?, audioTrack?, speaking, connectionQuality }>, local: { videoTrack?, micEnabled, camEnabled }, setMic, setCam, flip, disconnect }. Cleans up on unmount. Reacts to useLink status: on 'weak' it unsubscribes remote video (keeps audio) and reports videoPaused: true; on 'offline' it shows reconnecting.
3. VideoTile.tsx: attaches a track to a <video> (playsInline, autoplay, muted option, objectFit cover/contain, mirror option), handles autoplay rejection with a tap-to-play overlay. AudioSink.tsx for remote audio.
4. LiveView.tsx: <LiveView room label? fit? onState? publisherPrefix?> — the viewer for one-publisher rooms (a stage camera or a portal): states connecting / waiting for the camera ("No signal from this camera yet") / live (with a LIVE badge and viewer quality dot) / not configured (explains that live video needs LiveKit keys, compact, not an error wall) / weak link ("Video paused to save data — tap to load anyway"). Never autoplay video when the link is 'weak'.
5. index.ts barrel. Unit-test the pure parts (preset selection by link status, identity parsing).
Everything must degrade gracefully when backend.rtcToken throws NibiError('not_configured').`, { label: 'foundation-rtc', phase: 'Foundation' }),
])

log('Foundation done: ' + foundation.filter(Boolean).length + '/3 agents reported')
const foundationNotes = foundation.map((r, i) => `--- ${['foundation-ui', 'foundation-data', 'foundation-rtc'][i]} report ---\n${r ?? '(no report)'}`).join('\n\n')

const AFTER_FOUNDATION = `
The foundation is already written — read the real files before coding, do not assume: app/src/ui/* (primitives and their props), app/src/styles/tokens.css, app/src/state/*, app/src/lib/* (backend, geo, storage, platform, rtc), app/src/data/*, app/src/App.tsx (how overlays and tabs are hosted). Your entry-point files currently contain stubs: replace them, keeping the exact export names and props.

Foundation agents' reports:
${foundationNotes}
`

// ───────────────────────── Phase 2: features ─────────────────────────
phase('Features')

const FEATURES = [
  {
    key: 'map',
    prompt: `
YOUR ROLE: map — the home screen. This is the hero of the demo; it must look stunning and feel instant.

You own: app/src/features/map/*, app/src/state/map.ts, app/src/data/venues.ts, stages.ts, gates.ts, walkways.ts, data/index.ts if needed (keep the documented API; lineup.ts belongs to the stage agent).

Read ${ROOT}\\docs\\venue-research.md — it has the real Nibiru layout in metres from the centre (43.964672 N, 28.643956 E), sizes, and the look of the official 3D map. Build OUR OWN original stylized low-poly night map with the same general layout — do not copy their artwork or logos.

Build with maplibre-gl 6 (read its types):
1. Venue "nibiru" (mapKind 'stylized'): a fully OFFLINE style — no tile requests at all. Background + GeoJSON sources generated in code from data: outer ground, sea and beach strip to the east, lawns, plaza paving, paths, the arena rectangle with its two round lawns, the three stages (Arena main stage, Central Stage, Beer Garden stage) as fill-extrusions with a glowing front face in the stage colour, a scatter of small kiosk boxes in the plaza and food rows, ferris wheel and planet-sphere stand-ins (extruded discs are fine), camping and parking outside the fence, the railway on the west. Night palette (deep indigo ground, dark green lawns, slate paths), light/fog/sky tuned so it reads as a toy city at night. Pitch about 55°, bearing about -18°, max bounds around the venue, smooth fly animations.
2. Venue "hackstage" (mapKind 'street'): real-world vector tiles with 3D building extrusions from OpenFreeMap (https://tiles.openfreemap.org/styles/… — check which style ids exist; restyle to our dark palette via setPaintProperty or a custom style JSON using their vector source), centred on the user's first real GPS fix (anchor persisted via the data layer). Until there is a fix show a calm "Waiting for GPS" state. Place a demo stage ("Hackstage Main") and three gates including the custom gate around the anchor at offsets of 20–60 m so routing and the live demo work inside the event hall. If tiles fail to load (offline), fall back to a plain dark ground with the demo geometry so the screen is never blank.
3. Gates for nibiru: entrance gates at the two real access gates plus meeting-point gates inside, named after cities (Tokyo, Berlin, Lagos, Atlanta, Seoul…) and invented sponsor names (no real brands), and the custom gate ("Your Gate") on the central lawn. The custom gate's live Pov room is rooms.portal(CUSTOM_GATE_ID) in BOTH venues; other gates use recording Povs with no src (the portal agent renders a generated far-side visual when src is missing) — keep povs as a pair [this side, far side].
4. Markers (maplibre Markers hosting React via createPortal): me (blue dot, accuracy ring, heading cone when heading is known), friends (FriendBubble from features/friends; smooth interpolation between fixes; stale styling after LOCATION_STALE_MS), stages (StageBubble with the artist on now from nowPlaying), gates (GateBubble). Keep markers cheap: no re-render of the whole map on every fix.
5. Interaction (exact product rule): tap a stage icon → usePlayer.play(stageId, artistId) (snippet starts); tap the same stage again, or long-press any stage (450 ms, with haptic) → useUi.open({ kind:'stage', stageId }); tap anywhere on the map that is not a marker → usePlayer.stop() and clear selection. Tap a friend → open overlay friend. Tap a gate → open overlay gate.
6. Routing: for nibiru a hand-built walkway graph (nodes + edges along the real paths between gates, plaza, stages) with A* from the user's nearest node to the target; for hackstage a straight line. Draw the route as a glowing line in the target colour with a moving dash, plus a floating route banner (target name, distance, walking minutes, cancel). Live-update when the user or a target friend moves; arrival within 15 m → haptic + toast and clear. If the user is far outside the venue (e.g. sitting in the hall while viewing Nibiru), still draw the route from the nearest entrance gate and show a chip "You are 212 km away — switch to Hackstage".
7. Chrome floating over the map in glass: venue switcher (Segmented: Nibiru · Hackstage) top centre below the status bar, recenter-on-me button, compass/reset-bearing, a horizontal "crew strip" of friend avatars above the tab bar (tap = fly to friend, shows distance), and a now-playing hint when a snippet is playing.
8. state/map.ts with the documented API plus what you need (camera commands via a small event emitter rather than React state).
Tests for A* and the route length. Must run at 60 fps on a mid-range Android: avoid layout thrash, throttle marker updates.`,
  },
  {
    key: 'stage',
    prompt: `
YOUR ROLE: stage — stages, artists, song snippets and the live multi-camera view.

You own: app/src/features/stage/*, app/src/state/player.ts, app/src/data/lineup.ts, app/scripts/fetch-snippets.mjs, app/public/snippets/*, app/public/povs/*.

Build:
1. data/lineup.ts (keep the documented API): 3 Nibiru stages' worth of sample programme (ids must match stages in data/stages.ts — read it; the map agent may be editing it concurrently, so key your slots by the stage ids you find and also tolerate unknown ids) plus the hackstage demo stage. About 14 artists: the announced 2027 names in docs/venue-research.md (Lil Uzi Vert, Yeat, Swae Lee, Trippie Redd, Ken Carson) plus well-known Romanian trap/hip-hop acts. Times are SAMPLE data re-based to the current time so every stage always has an artist on now and one up next. Artist images: generated monogram tiles (no photos of real people).
2. scripts/fetch-snippets.mjs (Node 22, no new deps; ffmpeg is on PATH): for each artist query the public Deezer API (https://api.deezer.com/search?q=artist:"…"&limit=1 — the team approved using Deezer's free 30-second previews for the demo), download the preview, transcode with ffmpeg to mono Ogg/Opus about 32 kbps, 15 s from the loudest part or from 8 s in, with short fade in/out, into app/public/snippets/<artistId>.ogg, and write app/public/snippets/manifest.json (title, duration, bytes). If a download fails, synthesize a distinct 15 s beat for that artist with ffmpeg (sine/noise filters) so the app always has audio. RUN the script and report sizes. Audio files are git-ignored; the manifest is committed.
3. state/player.ts + PlayerHost.tsx: one shared audio element; play(stageId, artistId) fades in the snippet, stop() fades out; ends by itself after the snippet; progress 0..1; only one snippet at a time; pauses when a call starts (subscribe to useCall) or a live view is opened; a small glass now-playing pill (artist, title, animated bars, stop button) that sits above the tab bar on the map tab.
4. StageBubble.tsx (map marker): artist tile in a ring of the stage colour, stage name, animated equalizer bars when playing, a red LIVE dot when the stage has a live Pov; pressed and selected states. Small, crisp, readable on a busy map.
5. StageSheet.tsx (overlay): hero = multi-camera viewer — the big view plus thumbnails of the other points of view; tapping a thumbnail swaps it into the big view with a smooth transition. A 'live' Pov renders <LiveView room=…/> from @/lib/rtc; a 'recording' Pov renders a looping muted <video> if src exists, otherwise an original generated stage visual (canvas: moving light beams/crowd silhouettes in the stage colour) so it always shows something. Each stage gets two povs: "Stage cam" (live, room rooms.stagePov(stageId,'cam1')) and "Crowd cam" (recording, src '/povs/<stageId>.mp4' if the file exists). Below: now playing with snippet play button, up next with countdown, full programme list, "Take me there" (routes on the map), "Share with crew" (sends a pin message — use useChat; let the user pick a conversation in a small inline picker).
6. StageCamScreen.tsx: turns this phone into a stage camera — pick stage, preview, "Go live" publishes the back camera (video only by default, mic optional) to rooms.stagePov(stageId,'cam1') with identity identities.stageCam(...) via @/lib/rtc; shows bitrate/viewers if available; keeps the screen awake if possible; clear "not configured" state without LiveKit keys.
Tests for nowPlaying/rebasing. Explain in your report how the team drops a real crowd recording into app/public/povs/.`,
  },
  {
    key: 'identity',
    prompt: `
YOUR ROLE: identity — onboarding with the festival ticket, the ticket wallet, and friends.

You own: app/src/features/onboarding/*, app/src/features/ticket/*, app/src/features/friends/*, app/src/lib/qr/*, app/src/lib/contacts.ts, app/public/tickets.html.

Build:
1. lib/qr/: <QrScanner onResult onError/> — live camera scanner (getUserMedia back camera, jsQR on a downscaled canvas at about 8 fps, torch toggle when supported, a clean viewfinder with animated corner brackets, permission-denied and no-camera states, always a "type the code instead" path); <QrCode value size/> rendering with the qrcode package to SVG with rounded modules and optional centre logo; parseQr(payload) → { kind:'user'|'ticket'|'gate', value } using the prefixes in contracts.
2. Onboarding.tsx — a short, beautiful flow: (a) welcome with the Nibi wordmark and one line of promise, language toggle; (b) scan your ticket (QrScanner; manual entry validated with TICKET_CODE_PATTERN; a discreet "Use a demo ticket" action that generates a valid code) → backend.redeemTicket; if the ticket already has an owner, restore that profile; (c) your name + photo (take a selfie or pick a file; crop to a square and compress to a 96 px JPEG data URL of at most 6 KB; initials fallback); optional phone number for contact matching with a plain explanation that only a hash leaves the phone; (d) permission priming for location with an honest explanation (always shared with friends, 60 s background ping), then request it; (e) done → useSession.signIn. Handle offline and errors at every step.
3. TicketTab.tsx — the ticket living in the app, Apple-Wallet quality: a pass card with festival name, tier, dates, entry gate, holder name, big QR of the ticket, brightness hint; below it "My Nibi ID" card with the user's id in large type, QR to add me, copy and share actions.
4. CrewTab.tsx — friends list: accepted friends sorted by distance with live distance, direction arrow relative to the phone's heading when available, "last seen 2 min ago" when stale; incoming requests with accept/decline; outgoing pending; empty state that teaches how to add; prominent Add button.
5. AddFriendSheet.tsx — Segmented: Scan (QrScanner, instant accept with a satisfying success state), ID (TextField with auto-format NIBI-XXXX, lookup preview of the profile before sending the request), Contacts (lib/contacts.ts: @capacitor-community/contacts on native — read its types — or the browser Contact Picker API, or a manual phone field; hash with lib/hash and call backend.matchContacts; list matches with add buttons).
6. FriendSheet.tsx — friend profile: avatar, name, id, distance + last seen, actions: Message (useChat.openDm → open conversation overlay), Audio call, Video call (useCall.start), Take me there (route to friend), Remove friend (confirm).
7. FriendBubble.tsx (map marker): photo bubble with a coloured ring (profile hue), name chip, soft pulse when moving, dimmed with a clock badge when stale, selected state; about 44 px, crisp.
8. app/public/tickets.html: a standalone printable page with 8 demo tickets (valid codes, QR rendered inline without network — embed a tiny QR generator or pre-rendered SVGs) so the team can scan them from a laptop screen at the demo.
Tests for parseQr, id formatting, photo size budget logic.`,
  },
  {
    key: 'chat',
    prompt: `
YOUR ROLE: chat — conversations that survive a dead network.

You own: app/src/features/chat/*; you may extend (not break) app/src/state/chat.ts.

Build:
1. ChatTab.tsx: conversation list (avatar or stacked group avatars, name, last message preview with type icons, time, unread badge, a small "waiting for signal" mark when the outbox holds something for it), search filter, New chat (pick a friend) and New group (name + multi-select friends) flows, good empty state.
2. ConversationScreen.tsx (overlay): messages grouped by sender and minute with day separators; bubbles for text, photo (blurred thumb first, tap for full-screen viewer), voice note (waveform, play/pause, duration), pin (mini map-style card with the place label and "Take me there" → routeTo + switch to map); per-message status (queued clock, sending, sent, failed with retry); auto-scroll rules that do not fight the user; header with avatar/name, audio and video call buttons for DMs (useCall.start); keyboard-safe composer.
3. Composer: text field that grows, send button, hold-to-record voice notes (MediaRecorder, Opus if supported, max 60 s, slide to cancel, live waveform, compute 32 peaks) → sendMedia('voice'), camera button → overlay camera, "+" menu to share a meeting point: my current location, or pick a stage or gate from the data layer → pin message.
4. SnapCamera.tsx (overlay, Snapchat-style): full-screen live camera, big shutter, flip camera, flash/torch if supported, after capture a preview with a caption line and Send. On send: (a) save the photo to the phone gallery — on native via @capacitor-community/media or @capacitor/filesystem (read the types; album "Nibi"), on web trigger a download — and (b) queue it through useChat.sendMedia('photo'), which only uploads when the link is 'online'. Downscale to at most 1280 px JPEG quality about 0.7 and generate a tiny blurred thumb (about 24 px data URL). Show clearly in the conversation when a photo is "Saved to gallery · will send when signal is good".
5. Outbox behaviour in the UI: a slim banner in the conversation when offline or weak, explaining what is queued; everything typed offline appears instantly and sends later in order.
Tests for the peaks computation and message grouping. Polish matters: this must feel like iMessage, with spring-animated bubbles and a perfect keyboard experience on Android WebView (use visualViewport).`,
  },
  {
    key: 'call',
    prompt: `
YOUR ROLE: call — audio and video calls between friends.

You own: app/src/features/call/*, app/src/state/call.ts.

Build:
1. state/call.ts with the documented API: start(friendId, media) creates callId + room rooms.call(me, friend), sends { type:'invite' } via backend.sendSignal and enters 'ringing'; incoming invites (backend.onSignal) create an incoming ActiveCall unless busy (then auto-decline); accept → 'connecting' → 'live' once the room connects; decline/hangup signal the peer; 30 s ring timeout; all transitions idempotent; survives duplicate signals. Opens/closes the 'call' overlay through useUi.
2. CallHost.tsx (always mounted): subscribes to signals, shows an incoming-call glass banner at the top (avatar, name, audio/video, accept and decline) over any tab, plays a ringtone synthesized with Web Audio (no audio files) and vibrates; outgoing ringback tone.
3. CallScreen.tsx (overlay): video call = remote full-bleed, local picture-in-picture (draggable to corners), controls bar (mute, camera, flip, end) in glass; audio call = large avatar with speaking ring and call timer. Uses useLiveRoom from @/lib/rtc with publish { audio: true, video: media === 'video' }. Weak-signal behaviour: when useLink is 'weak', or the connection quality drops, switch video off automatically and show "Video paused — weak signal" with a manual override; keep audio alive. End-of-call summary line (duration, data used if available).
4. Without LiveKit keys (NibiError 'not_configured'): the call flow still works end to end as signalling (ringing, accept, timer) and the screen shows the avatar view with a small honest note that media needs LiveKit keys. With the mock backend's simulated friends, a bot accepts after about 2 s.
Tests for the call state machine (every signal in every phase).`,
  },
  {
    key: 'portal-app',
    prompt: `
YOUR ROLE: portal-app — the gates and the Portal inside the phone app. (The big-screen Portal kiosk itself is built by another team in portal/ — do not touch it.)

You own: app/src/features/portal/*.

Concept: gates are huge circular portals ("a round concrete-and-metal gate with a circular screen and a camera, showing another place live"). They stand at the entrances and as meeting points, named after cities and sponsors. Every gate has two points of view (this side and the far side); the user picks which one is large. Exactly one gate — the custom gate — can be called from the phone; its screen applies automatic blur, a few seconds of delay and an obscene-gesture detector to whatever callers show.

Build:
1. GateBubble.tsx (map marker): a small ring/portal glyph in the gate colour with the gate name; entrance gates and meeting gates are distinguishable; the custom gate has a subtle live pulse; selected state.
2. GateSheet.tsx (overlay): hero = a circular portal viewer (the ring is part of the design: metal/concrete rim drawn in CSS/SVG, the video inside a circle) showing the large point of view, with the second one as a small circle you tap to swap (animated). A 'live' Pov → <LiveView room=…/> from @/lib/rtc. A 'recording' Pov with src → looping muted video; without src → FarSideVisual, an original generated canvas animation of the far city (a parallax night skyline unique per city name, seeded from the name; for sponsor gates an abstract branded light pattern) so it always shows something beautiful without any footage. Below: gate name, kind (city / sponsor / your gate), role (entrance / meeting point), distance from me, how many friends are near it (within 40 m, from useFriends), actions: "Meet here" (send a pin to a conversation — small inline conversation picker using useChat), "Take me there", and for the callable gate a primary "Call the Portal" button → overlay portalCall.
3. PortalCallScreen.tsx (overlay): joins the gate's live room with publish { audio: true, video: true } and identity identities.user(me.id) via useLiveRoom; shows the portal's feed large inside the ring and the user's own camera small; an honest notice sheet before connecting: "You are about to appear on a public screen. Your video is delayed about 3 seconds, and obscene gestures are blurred automatically." with Continue / Cancel; in-call controls (mute, camera, flip, leave); graceful states for not configured, portal offline (nobody publishing as portal:*), and weak signal (audio only).
4. FarSideVisual.tsx as a reusable component (also fine for the stage agent to copy the idea, but do not edit their files).
Keep the generated visuals cheap (cap at 30 fps, pause when not visible). Tests for the seeded skyline generator being deterministic.`,
  },
  {
    key: 'cloud',
    prompt: `
YOUR ROLE: cloud — the real backend implementation and its setup. No cloud keys exist yet, so you cannot run against real services: write careful code against the installed SDK types, make everything fail soft, and give the human a 5-minute setup guide.

You own: app/src/lib/backend/cloud/*, ${ROOT}\\supabase\\*, ${ROOT}\\docs\\CLOUD-SETUP.md, app/scripts/cloud-smoke.mjs.

Build:
1. supabase/schema.sql — idempotent, pasteable into the Supabase SQL editor: tables profiles (id text pk = UserId, name, photo, hue, ticket_code, phone_hash, created_at), tickets (code pk, tier, owner_id…), friendships (a, b, status, via, requested_by, timestamps; one row per pair), conversations, conversation_members, messages (id uuid pk client-generated, conv_id, sender_id, body jsonb, sent_at), locations (user_id pk, lat, lng, acc, heading, ts, background) as a durable last-known fallback; indexes; realtime publication for messages, friendships, conversation_members; a public storage bucket "media"; DEMO-ONLY open row-level-security policies for the anon role, with a loud comment saying so; an RPC to allocate a unique user id and claim a ticket atomically.
2. lib/backend/cloud/index.ts: export function createCloudBackend(env: NibiEnv): Backend, composed from small modules:
   - supabase.ts (client), identity.ts, friends.ts, chat.ts (messages via insert + realtime postgres_changes; idempotent on message id), media.ts (storage upload, public URL).
   - mqtt.ts: one MQTT-over-WebSocket connection (read the mqtt v5 package types) with clean=false session, clientId derived from the user id, keepalive tuned for mobile (about 45 s), exponential reconnect, last-will; subscribes to the signal and nudge topics for me and to the location topics of accepted friends (resubscribe when the friend list changes); publishes my location with encodeLocation from @shared/wire as a RETAINED 16-byte message at QoS 0; call signals as QoS 1 JSON; counts every byte up and down for usage(); derives LinkStatus from navigator.onLine + MQTT connection state + round-trip latency of a tiny periodic ping (weak when latency is high or reconnects are frequent).
   - While offline keep only the newest location and send it on reconnect. Also upsert the location row in Supabase at most once a minute as a durable fallback, and on start read friends' last-known rows.
   - rtcToken via mintRtcToken from @shared/rtc with identities.user(me), display name from the profile.
   - Respect useSession.invisible? No — the backend stays UI-agnostic: the location feature decides whether to call publishLocation.
3. supabase/functions/livekit-token/index.ts: the production path (Deno edge function that signs the same grant server-side), not used by the demo build; documented.
4. docs/CLOUD-SETUP.md IN ROMANIAN for the human, step by step with exact clicks: create a Supabase project, paste schema.sql, copy URL + anon key; create a LiveKit Cloud project, copy URL + key + secret; optional private MQTT broker (the default public broker needs nothing); fill .env.local at the repo root from .env.example; choose a VITE_NIBI_NS; how to verify (run the smoke script). State plainly the demo shortcuts (open policies, client-side token signing, public broker).
5. app/scripts/cloud-smoke.mjs: a Node script that, given .env.local, checks Supabase reachability + tables, MQTT connect/publish/subscribe round trip of a 16-byte packet, and LiveKit URL reachability, printing a clear pass/fail table.
Tests (vitest, with fakes — no network): topic building, location packet path through a fake MQTT client, friendship row ↔ Friend mapping, link-status derivation.`,
  },
  {
    key: 'android',
    prompt: `
YOUR ROLE: android — real GPS (foreground + 60-second background ping), the Android shell, and a debug APK. You are the ONLY agent allowed to run npm install, and only if a native plugin is truly missing (already installed: @capacitor/core, android, cli 9.2, geolocation, app, network, haptics, status-bar, filesystem, preferences, local-notifications, @capacitor-community/background-geolocation 2.0, contacts, media).

You own: app/src/features/location/*, app/capacitor.config.ts, app/android/** (generated), app/resources/* (icon/splash sources), ${ROOT}\\docs\\ANDROID.md.

Environment: Windows 11. Android SDK at %LOCALAPPDATA%\\Android\\Sdk (platform android-37.0, build-tools 36.0.0, platform-tools with adb, an AVD "Medium_Phone_API_37.0"). No system Java: use Android Studio's bundled JDK 25 at "C:\\Program Files\\Android\\Android Studio\\jbr" (set JAVA_HOME for gradle; also write android/local.properties with sdk.dir). Capacitor 9 targets compileSdk 37 and AGP 9.4.

Build:
1. features/location/LocationHost.tsx (always mounted, renders nothing or a tiny permission prompt): foreground tracking with @capacitor/geolocation on native and navigator.geolocation on web (high accuracy); writes every fix to useFriends.setMyFix; publishes through backend.publishLocation at the contract cadence (5 s when moving more than about 5 m, 20 s when idle), skipping publishes when useSession.invisible; device heading from DeviceOrientation/compass when available; battery level when available; feeds the hackstage venue anchor (setHackstageAnchor from the data layer) on the first good fix; handles permission denied with a clear, non-blocking prompt that deep-links to settings.
2. Background: when the app is not in the foreground, a location ping every 60 s. Use @capacitor-community/background-geolocation (read its README and types in node_modules: it runs an Android foreground service with a persistent notification and delivers fixes to the WebView) with a distance filter/interval tuned to about one fix per minute, publish each via backend.publishLocation({ …, background: true }). Notification text: "Nibi is sharing your location with your crew". Stop cleanly on sign-out and when invisible. If the plugin cannot do this on Capacitor 9, write a minimal custom Capacitor plugin in the android project (foreground service + FusedLocationProvider/LocationManager) with the same JS surface. Explain honestly in docs/ANDROID.md what Android may do to background work (battery optimisation) and the one setting the team should flip on the demo phones.
3. Android shell: capacitor.config.ts (appId ro.nibi.app, appName Nibi, webDir dist, android scheme https, dark background #050507, allow mixed content off); npx cap add android; AndroidManifest permissions: INTERNET, ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION, ACCESS_BACKGROUND_LOCATION, FOREGROUND_SERVICE, FOREGROUND_SERVICE_LOCATION, POST_NOTIFICATIONS, CAMERA, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS, READ_CONTACTS, VIBRATE, WAKE_LOCK, plus what the media plugin needs; make sure the WebView grants camera/microphone to getUserMedia; edge-to-edge with correct status/navigation bar colours; portrait lock; app icon and splash generated from an original Nibi mark (ember #FF5A2A on #050507 — check app/src/assets for the logo SVG the UI agent made, otherwise draw a simple one) as adaptive icon resources (you can render PNGs with a small Node script or ffmpeg; no new npm deps unless necessary).
4. Build a debug APK: the web app is still being written by other agents, so "npm run build" may fail right now — if it does, create a minimal placeholder dist/index.html just to prove the native build, run npx cap sync android, then gradlew assembleDebug with JAVA_HOME set. Fix whatever the toolchain needs (gradle wrapper version vs JDK 25, missing SDK pieces — you may download SDK components with the SDK manager if required). Do not launch the emulator. Leave the final real build to the integration step, but make it one command: add "scripts" guidance in docs/ANDROID.md (you cannot edit package.json — document the exact commands instead), including installing on a USB phone with adb and viewing logs.
Report the exact build command line that worked and the APK path, or exactly where it failed and why.`,
  },
]

const RESUME_NOTE = `
IMPORTANT — YOU ARE CONTINUING INTERRUPTED WORK. A previous agent was stopped part-way through this exact brief. Its files are on disk and may be complete, partial, or cut off mid-edit. Before writing anything: list every file in the folders you own, read them, and run the typecheck. Keep everything that is good — do NOT rewrite working code from scratch. Then finish what the brief asks for that is missing, broken or still a stub, fix errors in your files, and run your tests. If a build step (snippets fetched, android project generated) is already done, verify it instead of redoing it.
`

const features = await parallel(FEATURES.map(f => () =>
  agent(COMMON + AFTER_FOUNDATION + RESUME_NOTE + f.prompt, { label: f.key, phase: 'Features', model: 'opus' })
    .then(r => ({ key: f.key, report: r }))
))

const featureNotes = features.map((r, i) => `--- ${FEATURES[i].key} report ---\n${r && r.report ? r.report : '(agent failed or returned nothing)'}`).join('\n\n')
const missing = FEATURES.filter((f, i) => !features[i] || !features[i].report).map(f => f.key)
if (missing.length) log('Feature agents with no report: ' + missing.join(', '))

// ───────────────────────── Phase 3: integrate ─────────────────────────
phase('Integrate')

const integration = await agent(COMMON + `
YOUR ROLE: integrator. The fan-out is finished; you now own the WHOLE app/ tree (and may fix anything in it, but not shared/ contracts unless a contract is genuinely wrong — then fix it and note it). Nobody else is writing now, and you may run npm install if a dependency is truly missing.

Reports from all agents:
${foundationNotes}

${featureNotes}

Do, in order:
1. cd "${APP}" && npx tsc -p tsconfig.app.json --noEmit — fix every error properly (no "any" casts to silence real mismatches; reconcile the two sides to the contract in ARCHITECTURE.md).
2. Grep for "TODO(integration)" across app/src and resolve each one for real.
3. Check that every fixed entry point in ARCHITECTURE.md is a real implementation (no leftover stubs), that App.tsx mounts all hosts and overlays, and that cross-feature flows are wired: stage tap → snippet → second tap/long-press → sheet → take me there → route on map; friend bubble → friend sheet → message/call/route; gate → sheet → call the portal; chat pin → route; settings → stage camera mode; onboarding → signed-in shell; language switch updates every screen; invisible mode stops publishing; demo crowd toggle.
4. npx vitest run — fix failing tests (fix the code if the code is wrong, the test if the test is wrong).
5. npm run build — must succeed. Report bundle sizes; if the main chunk is huge, lazy-load heavy, rarely used pieces (mediapipe, livekit, maplibre are candidates for dynamic import where it is cheap to do).
6. If the Android project exists: npx cap sync android, then build the debug APK using the exact command from docs/ANDROID.md (JAVA_HOME = "C:\\Program Files\\Android\\Android Studio\\jbr"). Report the APK path and size.
Do not start a dev server or a browser. Final report: what you fixed, what still does not work, the build/test/APK results with real numbers, under 400 words.`, { label: 'integrate', phase: 'Integrate', model: 'opus' })

// ───────────────────────── Phase 4: review ─────────────────────────
phase('Review')

const FINDINGS = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          line: { type: 'number' },
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          title: { type: 'string' },
          detail: { type: 'string' },
          fix: { type: 'string' },
        },
        required: ['file', 'severity', 'title', 'detail', 'fix'],
      },
    },
  },
  required: ['findings'],
}

const REVIEW_COMMON = `
You are reviewing the Nibi phone app (${APP}) after integration. Read ${ROOT}\\docs\\ARCHITECTURE.md and ${ROOT}\\shared\\contracts.ts first. READ-ONLY: do not edit any file, do not run dev servers. Report only findings you verified by reading the actual code path end to end — each with file, line, a concrete failure scenario, and a specific fix. No style nitpicks, no speculation. At most 15 findings, most severe first.

Integrator's report:
${integration ?? '(none)'}
`

const reviews = await parallel([
  () => agent(REVIEW_COMMON + `
LENS: correctness of the demo-critical flows on a real Android phone. Trace each of these through the code and find what breaks: ticket scan → profile → signed in; two phones adding each other by QR and seeing each other move on the map (cloud backend path: MQTT subscribe/resubscribe, retained packets, decode); the stage tap / second tap / long-press / tap-outside rule; snippet playback (autoplay policy inside a WebView, file paths under Capacitor's https://localhost); route drawing; chat send while offline then reconnect (ordering, duplicates); incoming call while another overlay is open; camera/microphone permission flows; overlay stack + Android back button; memory/leak hazards (listeners, intervals, MediaStreams, maplibre markers not removed); race conditions at boot.`, { label: 'review:correctness', phase: 'Review', schema: FINDINGS, model: 'opus' }),
  () => agent(REVIEW_COMMON + `
LENS: design craft. If the Skill tool offers "design-review" and "design-deslop", load them and apply their method. Judge the UI code against the design system in ARCHITECTURE.md ("Apple-slick, festival night"): hierarchy and focal point on each screen, consistent use of tokens and primitives (find hard-coded colours/radii/spacings and one-off restyles), touch targets under 44pt, safe-area mistakes, missing loading/empty/error/offline states, text that would overflow in Romanian, contrast failures on glass over a bright map, motion that would jank (animating layout properties, non-composited blur on large areas), anything that looks AI-generated or generic. Give fixes as exact code-level changes.`, { label: 'review:design', phase: 'Review', schema: FINDINGS, model: 'opus' }),
  () => agent(REVIEW_COMMON + `
LENS: the weak-signal promise, which is the core of the pitch. Verify in code that: nothing on the Nibiru map needs the network; snippets and programme are bundled; a location update is really 16 bytes on the wire and is not also being sent as JSON somewhere; no polling loops or chatty refetches; the outbox really holds media until the link is 'online' and text until not 'offline', and survives an app restart; video never auto-starts on a weak link; reconnect storms are impossible (backoff, jitter); data-usage counters are honest; background pings are about one per 60 s and stop when invisible/signed out; battery hazards (high-accuracy GPS left on, wake locks, 60 fps canvases running off-screen). Also list any claim in docs/ARCHITECTURE.md's "Low-bandwidth principles" that the code does not actually deliver.`, { label: 'review:weak-signal', phase: 'Review', schema: FINDINGS, model: 'opus' }),
])

const allFindings = reviews.filter(Boolean).flatMap((r, i) => (r.findings || []).map(f => ({ ...f, lens: ['correctness', 'design', 'weak-signal'][i] })))
log('Review findings: ' + allFindings.length + ' (' + allFindings.filter(f => f.severity === 'blocker').length + ' blockers, ' + allFindings.filter(f => f.severity === 'major').length + ' major)')

// ───────────────────────── Phase 5: fix ─────────────────────────
phase('Fix')

let fixReport = '(no findings to fix)'
if (allFindings.length) {
  fixReport = await agent(COMMON + `
YOUR ROLE: fixer. You own the whole app/ tree now; nobody else is writing. Reviewers produced the findings below. For EACH finding: open the code, decide whether it is real (reviewers can be wrong — if it is not real, say why in one line and skip it), and if real fix it properly at the root. Do blockers and majors first, then minors if they are quick. Then run: npx tsc -p tsconfig.app.json --noEmit, npx vitest run, npm run build — all must pass — and, if app/android exists, npx cap sync android and rebuild the debug APK with the command in docs/ANDROID.md.

Findings (JSON):
${JSON.stringify(allFindings, null, 1)}

Final report: for every finding one line — fixed / not real (why) / deferred (why) — then the final typecheck, test, build and APK results with real numbers.`, { label: 'fix', phase: 'Fix', model: 'opus' })
}

return {
  foundation: foundationNotes,
  features: featureNotes,
  integration,
  findings: allFindings,
  fixReport,
}
