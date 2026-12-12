# Nibi on Android

The Android shell is a Capacitor 9 project in `app/android`. App id `ro.nibi.app`, name "Nibi", min SDK 26, compile/target SDK 37, AGP 9.4, Gradle 9.8.2.

## One command

From `app/`. Node 22.6+ works. The Capacitor 9 CLI asks for Node 24, and `resources/cap.cjs` works around that.

| What | Command |
|---|---|
| Web build, cap sync, debug APK | `node resources/android.cjs build` |
| Same, with the `tsc -b` typecheck first | `node resources/android.cjs build --typecheck` |
| Native shell only (reuse `dist/`) | `node resources/android.cjs build --skip-web` |
| Build, install on every USB phone, launch | `node resources/android.cjs run` |
| Install the existing APK and launch | `node resources/android.cjs install` |
| App logs: WebView console, Capacitor, crashes | `node resources/android.cjs logs` |
| List phones adb can see | `node resources/android.cjs devices` |
| Capacitor CLI on Node < 24 | `node resources/cap.cjs sync android` |

You do not need to set `JAVA_HOME` or `ANDROID_HOME`. The script finds Android Studio's bundled JDK (`C:\Program Files\Android\Android Studio\jbr`) and the SDK (`%LOCALAPPDATA%\Android\Sdk`). It also writes `android/local.properties` if that file is missing.

**APK:** `app/android/app/build/outputs/apk/debug/app-debug.apk`, about 16.5 MB.

### Doing the same by hand

In PowerShell, from `app/`:

```powershell
npx vite build
node resources/cap.cjs sync android
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
cd android; .\gradlew.bat assembleDebug; cd ..
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r android\app\build\outputs\apk\debug\app-debug.apk
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" logcat -v time Capacitor:V Capacitor/Console:V chromium:I AndroidRuntime:E *:S
```

### Debugging the WebView

1. Open `chrome://inspect` in desktop Chrome while the phone is plugged in.
2. Click **inspect** on Nibi to get the full DevTools for the app.

### USB phone setup

1. Open Settings > About phone and tap **Build number** 7 times.
2. Open Developer options and turn on **USB debugging**.
3. Plug in the phone and accept the "Allow USB debugging" prompt.

## What the native side does

- **Edge-to-edge.** `MainActivity` makes both system bars transparent with light icons. The page pads itself with `env(safe-area-inset-*)`. The window background is `#050507`, so there is no white flash.
- **Orientation.** Portrait only.
- **Splash.** Uses the AndroidX SplashScreen API.
- **Icons.** The adaptive icon and the monochrome (themed) icon are vector drawables of the Nibi mark: ember `#FF5A2A` on `#050507`. Sources are in `app/resources/*.svg`. The `ic_stat_nibi` notification icon is also a vector.
- **Permissions.** The manifest declares:
  - INTERNET and network state
  - FINE, COARSE and BACKGROUND location
  - FOREGROUND_SERVICE and FOREGROUND_SERVICE_LOCATION
  - POST_NOTIFICATIONS
  - CAMERA, RECORD_AUDIO and MODIFY_AUDIO_SETTINGS
  - READ_CONTACTS and WRITE_CONTACTS. The contacts plugin requires both; Nibi only reads.
  - READ_MEDIA_IMAGES and READ_MEDIA_VIDEO, plus legacy storage permissions, for the media plugin
  - VIBRATE and WAKE_LOCK
- **Camera and microphone in the WebView.** Capacitor's `BridgeWebChromeClient` answers `getUserMedia` by asking for the runtime CAMERA/RECORD_AUDIO permission, then granting it to the page. The page is served from `https://localhost`, which is a secure context. Mixed content is off and cleartext is off.
- **Deep links.** `nibi://…` opens the app.

## Location

The code is in `app/src/features/location`.

- **App on screen.** `@capacitor/geolocation` watches with high accuracy (fused provider, about one fix every 1–2 s). Every fix goes to the map. A fix is published every 5 s while you move and every 20 s while you stand still.
- **App in the background.** `@capacitor-community/background-geolocation` runs a foreground service with the persistent notification "Nibi is sharing your location with your crew". The tracker publishes at most one fix every 60 s, flagged `background: true`.
  - The service is started while the app is visible, because Android 12+ forbids starting it from the background.
  - It is stopped on sign-out and while you are invisible. Nothing is published while invisible.
  - `capacitor.config.ts` sets `useLegacyBridge: true`, as the plugin requires. Without it, the WebView stops receiving fixes after about 5 minutes in the background.
- **"While using the app" is enough.** A foreground service started from the visible app keeps location access, so Nibi never asks for "Allow all the time".
- **Permission refused.** A small card appears on the map. On Android it opens the app's settings page. If the phone's Location switch is off, the card offers to turn it on.

### What Android may do to this, honestly

- **Battery optimisation can still kill the service.** Doze, App Standby and vendor "battery savers" (Samsung, Xiaomi, Huawei, OnePlus are the worst) may freeze or kill it after a while, or stretch the 60 s pings to several minutes. A foreground service makes this much less likely; it does not make it impossible. Dense festival crowds with poor GPS also make fixes slower.
- **The notification can be hidden.** On Android 13+, if notifications are refused, the service still runs but its notification is hidden. The app asks once.
- **Swiping Nibi out of Recents stops the service** on most phones. That is expected.

### The one setting to flip on every demo phone

Settings > Apps > Nibi > **Battery** > **Unrestricted**. Older Android versions call this "Don't optimise".

On Samsung, also remove Nibi from Settings > Battery > Background usage limits > "Sleeping apps".

If a phone still drops pings, also set Settings > Apps > Nibi > Permissions > Location > **Allow all the time**. The manifest declares it for this reason.

## Known gaps

- Nothing has run on a real phone or the emulator from this pipeline yet. The APK builds; runtime behaviour on a device is untested.
- The web bundle's main chunk is about 1.3 MB. That is fine for an APK, but it could be split later.
