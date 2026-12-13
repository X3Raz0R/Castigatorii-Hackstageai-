# Test friends and groups on the laptop: two simulated phones (app/sim.html) on the left, the real phone's screen on the right.
#   .\sim.ps1             phone on the USB cable
#   .\sim.ps1 -Wireless   plug the phone in once, wait for its screen to show up, then pull the cable out
#   .\sim.ps1 -Phones ana,bogdan,cora   other names, 1 to 3 simulated phones
param(
  [switch]$Wireless,
  [string[]]$Phones = @()
)

$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$scrcpy = (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter 'Genymobile.scrcpy*' -Directory -ErrorAction SilentlyContinue |
  Get-ChildItem -Recurse -Filter scrcpy.exe | Select-Object -First 1).FullName
$env:ADB = $adb   # one adb for both, or they keep killing each other's server

# 127.0.0.1, not localhost: Windows tries IPv6 first and loses 2 s there.
function Test-Portal { try { (Invoke-RestMethod 'http://127.0.0.1:5180/health' -TimeoutSec 5).ok } catch { $false } }
if (-not (Test-Portal)) {
  Write-Host 'Pornesc portalul...'
  # The log goes to a file, not to the window: a click in a cmd window selects text, and that stops the
  # program at its next line of log until someone presses Enter. The portal froze like that in front of people.
  Start-Process cmd -ArgumentList '/k', 'npm run demo > relay.log 2>&1' -WorkingDirectory "$PSScriptRoot\portal" -WindowStyle Minimized
  $until = (Get-Date).AddSeconds(90)
  while (-not (Test-Portal)) {
    if ((Get-Date) -gt $until) { Write-Host 'Portalul nu a pornit. Uita-te in portal\relay.log.'; exit 1 }
    Start-Sleep 1
  }
}

# vite.config.ts: port 5173, host: true (every interface, so 127.0.0.1 answers).
function Test-App { try { [void](Invoke-WebRequest 'http://127.0.0.1:5173/sim.html' -UseBasicParsing -TimeoutSec 5); $true } catch { $false } }
if (-not (Test-App)) {
  Write-Host 'Pornesc aplicatia (npm run dev)...'
  Start-Process cmd -ArgumentList '/k', 'npm run dev > dev.log 2>&1' -WorkingDirectory "$PSScriptRoot\app" -WindowStyle Minimized
  $until = (Get-Date).AddSeconds(90)
  while (-not (Test-App)) {
    if ((Get-Date) -gt $until) { Write-Host 'Aplicatia nu a pornit pe portul 5173. Uita-te in app\dev.log (poate portul e ocupat).'; exit 1 }
    Start-Sleep 1
  }
}

# adb reverse forwards are lost every time the cable is pulled out or re-plugged: run this script again after that.
$usb = if (Test-Path $adb) { & $adb devices | Select-String '^\S+\s+device$' | Where-Object { $_ -notmatch ':5555' } }
if ($usb) {
  & $adb -d reverse tcp:5180 tcp:5180 | Out-Null
  Write-Host 'Telefonul ajunge la portal prin cablu. Daca scoti si bagi cablul la loc, ruleaza din nou .\sim.ps1'
}

# Real pixels, whatever the Windows display scaling is.
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public class SimWin {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr w, int x, int y, int cx, int cy, bool paint);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int how);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  delegate bool Each(IntPtr w, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  public static bool Place(string start, int x, int y, int cx, int cy) {
    bool done = false;
    EnumWindows((w, p) => {
      var s = new StringBuilder(200);
      GetWindowText(w, s, 200);
      if (!IsWindowVisible(w) || !s.ToString().StartsWith(start)) return true;
      ShowWindow(w, 9);
      MoveWindow(w, x, y, cx, cy, true);
      done = true;
      return false;
    }, IntPtr.Zero);
    return done;
  }
}
'@
[void][SimWin]::SetProcessDPIAware()
Add-Type -AssemblyName System.Windows.Forms
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea

$browser = 'C:\Program Files\Google\Chrome\Application\chrome.exe', 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { Write-Host 'Nu gasesc Chrome sau Edge. Deschide de mana http://localhost:5173/sim.html'; exit 1 }

# Its own profile, so the window opens where we say instead of as a tab in the human's Chrome, and keeps the camera permission.
$url = 'http://localhost:5173/sim.html'
if ($Phones) { $url += '?phones=' + ($Phones -join ',') }
$w = [int]($area.Width * 0.7)
Start-Process $browser -ArgumentList @('--new-window', $url, "--window-position=$($area.X),$($area.Y)", "--window-size=$w,$($area.Height)",
  '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', "--user-data-dir=`"$env:TEMP\nibi-sim`"")
$until = (Get-Date).AddSeconds(15)
while (-not [SimWin]::Place('Nibi, telefoane de test', $area.X, $area.Y, $w, $area.Height)) {
  if ((Get-Date) -gt $until) { Write-Host 'Nu gasesc fereastra cu telefoanele, muta-o cu mana in stanga.'; break }
  Start-Sleep -Milliseconds 300
}

if (-not $scrcpy) { Write-Host 'Lipseste scrcpy: winget install Genymobile.scrcpy, apoi ruleaza din nou .\sim.ps1'; exit 0 }
if (-not $Wireless -and -not $usb) { Write-Host 'Nu vad telefonul. Baga cablul, deblocheaza-l si ruleaza din nou .\sim.ps1'; exit 0 }

# The real phone flush against the right edge, nearly as tall as the screen above the taskbar.
$h = [int]($area.Height * 0.98); $pw = [int]($h * 1080 / 2340)
$options = @('--always-on-top', '--window-borderless', '--stay-awake', '--no-audio', '--show-touches', '--max-fps=60', '--max-size=1600',
  '--background-color=#0E0B0C', '--window-title=Nibi', "--window-height=$h", "--window-width=$pw",
  "--window-x=$($area.X + $area.Width - $pw)", "--window-y=$($area.Y + [int](($area.Height - $h) / 2))")
if ($Wireless) { $options += '--tcpip' } else { $options += '--select-usb' }
Write-Host 'Gata. Ca sa inchizi telefonul de pe ecran: Ctrl+C aici.'
$phone = Start-Process $scrcpy -ArgumentList $options -PassThru -NoNewWindow
$phone.WaitForExit()
