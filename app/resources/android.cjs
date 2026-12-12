#!/usr/bin/env node
/**
 * One-command Android workflow for Nibi. Run from anywhere:
 *
 *   node app/resources/android.cjs build      web build -> cap sync -> debug APK
 *   node app/resources/android.cjs install    adb install -r the APK on the USB phone(s)
 *   node app/resources/android.cjs run        build + install + launch
 *   node app/resources/android.cjs logs       logcat filtered to the app (Ctrl+C to stop)
 *   node app/resources/android.cjs devices    list phones adb can see
 *
 * Options for build / run:
 *   --typecheck   use `npm run build` (tsc -b && vite build) instead of `vite build`
 *   --skip-web    reuse the existing dist/ (only rebuild the native shell)
 *   --clean       gradle clean first
 *
 * It finds the JDK that ships with Android Studio and the Android SDK by itself;
 * set JAVA_HOME (JDK 21+) / ANDROID_HOME to override. Details: docs/ANDROID.md.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const APP_ID = 'ro.nibi.app';
const appDir = path.resolve(__dirname, '..');
const androidDir = path.join(appDir, 'android');
const apkPath = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const isWindows = process.platform === 'win32';
const exe = (name) => (isWindows ? `${name}.exe` : name);

function fail(message) {
  console.error(`\n[nibi] ${message}`);
  process.exit(1);
}

function firstExisting(candidates, probe) {
  for (const dir of candidates) {
    if (dir && fs.existsSync(path.join(dir, probe))) return dir;
  }
  return null;
}

/** Major version from the JDK's `release` file; 0 when unknown. */
function javaMajor(javaHome) {
  try {
    const text = fs.readFileSync(path.join(javaHome, 'release'), 'utf8');
    return Number(/JAVA_VERSION="(\d+)/.exec(text)?.[1] ?? 0);
  } catch {
    return 0;
  }
}

function findJavaHome() {
  const home = os.homedir();
  const found = firstExisting(
    [
      // A system-wide JDK 17 is common and fails with "invalid source release: 21".
      javaMajor(process.env.JAVA_HOME) >= 21 && process.env.JAVA_HOME,
      'C:\\Program Files\\Android\\Android Studio\\jbr',
      '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
      '/opt/android-studio/jbr',
      path.join(home, 'android-studio', 'jbr'),
    ],
    path.join('bin', exe('java')),
  );
  if (!found) fail('No JDK found. Install Android Studio or set JAVA_HOME to a JDK 21+.');
  return found;
}

function findSdk() {
  const home = os.homedir();
  const found = firstExisting(
    [
      process.env.ANDROID_HOME,
      process.env.ANDROID_SDK_ROOT,
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
      path.join(home, 'Library', 'Android', 'sdk'),
      path.join(home, 'Android', 'Sdk'),
    ],
    'platform-tools',
  );
  if (!found) fail('No Android SDK found. Install it with Android Studio or set ANDROID_HOME.');
  return found;
}

function run(command, args, options = {}) {
  console.log(`\n[nibi] ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: appDir, ...options });
  if (result.error) fail(`${command} could not start: ${result.error.message}`);
  if (result.status !== 0) fail(`${command} exited with code ${result.status}`);
}

/** npm / npx / gradlew are .cmd/.bat files on Windows and need a shell. */
function runShell(command, args, options = {}) {
  run(command, args, { shell: true, ...options });
}

function ensureLocalProperties(sdk) {
  const file = path.join(androidDir, 'local.properties');
  if (fs.existsSync(file)) return;
  // Java properties syntax: backslashes and colons are escaped.
  const escaped = sdk.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
  fs.writeFileSync(file, `sdk.dir=${escaped}\n`);
  console.log(`[nibi] wrote ${file}`);
}

function adb(sdk) {
  return path.join(sdk, 'platform-tools', exe('adb'));
}

function connectedDevices(sdk) {
  const out = spawnSync(adb(sdk), ['devices'], { encoding: 'utf8' });
  if (out.error) fail(`adb could not start: ${out.error.message}`);
  return out.stdout
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[1] === 'device')
    .map((parts) => parts[0]);
}

function build(flags) {
  const sdk = findSdk();
  const javaHome = findJavaHome();
  if (!fs.existsSync(androidDir)) fail('app/android is missing. Run: node resources/cap.cjs add android');
  ensureLocalProperties(sdk);

  if (!flags.has('--skip-web')) {
    if (flags.has('--typecheck')) runShell('npm', ['run', 'build']);
    else runShell('npx', ['vite', 'build']);
  }
  if (!fs.existsSync(path.join(appDir, 'dist', 'index.html'))) fail('dist/index.html is missing; the web build did not run.');

  run(process.execPath, [path.join(__dirname, 'cap.cjs'), 'sync', 'android']);

  const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk };
  // Absolute path: cmd.exe skips the current folder when NoDefaultCurrentDirectoryInExePath is set.
  const gradlew = `"${path.join(androidDir, isWindows ? 'gradlew.bat' : 'gradlew')}"`;
  const tasks = flags.has('--clean') ? ['clean', 'assembleDebug'] : ['assembleDebug'];
  runShell(gradlew, [...tasks, '--console=plain'], { cwd: androidDir, env });

  if (!fs.existsSync(apkPath)) fail('Gradle finished but the APK is not where it should be.');
  const megabytes = (fs.statSync(apkPath).size / 1024 / 1024).toFixed(1);
  console.log(`\n[nibi] APK ready (${megabytes} MB): ${apkPath}`);
}

function install() {
  const sdk = findSdk();
  if (!fs.existsSync(apkPath)) fail('No APK yet. Run: node resources/android.cjs build');
  const devices = connectedDevices(sdk);
  if (devices.length === 0) {
    fail('No phone found. Enable USB debugging, plug it in, accept the prompt on the phone, then retry.');
  }
  for (const serial of devices) run(adb(sdk), ['-s', serial, 'install', '-r', apkPath]);
  return { sdk, devices };
}

function launch(sdk, devices) {
  for (const serial of devices) {
    run(adb(sdk), ['-s', serial, 'shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`]);
  }
}

function logs() {
  const sdk = findSdk();
  // Console output of the WebView, Capacitor itself, the location service, and crashes.
  run(adb(sdk), [
    'logcat',
    '-v',
    'time',
    'Capacitor:V',
    'Capacitor/Console:V',
    'Capacitor/Plugin:V',
    'chromium:I',
    'AndroidRuntime:E',
    'ActivityManager:W',
    '*:S',
  ]);
}

const [command = 'help', ...rest] = process.argv.slice(2);
const flags = new Set(rest);

switch (command) {
  case 'build':
    build(flags);
    break;
  case 'install': {
    const { sdk, devices } = install();
    launch(sdk, devices);
    break;
  }
  case 'run': {
    build(flags);
    const { sdk, devices } = install();
    launch(sdk, devices);
    break;
  }
  case 'logs':
    logs();
    break;
  case 'devices':
    run(adb(findSdk()), ['devices', '-l']);
    break;
  default:
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*\n?/, '').replace(/^ \* ?/gm, ''));
}
