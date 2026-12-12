# Starts the jury demo: the portal full screen, with the phone's live screen beside it.
#   .\demo.ps1             phone on the USB cable
#   .\demo.ps1 -Wireless   plug the phone in once, wait for its screen to show up, then pull the cable out
#   .\demo.ps1 -Screen 2   show it on the second display (projector)
#   .\demo.ps1 -Portal golf   another portal: tokyo, golf, boulevard, festival, mirror, planet, logo
#   .\demo.ps1 -All        all seven portals in normal windows side by side, without the phone's screen
param(
  [switch]$Wireless,
  [int]$Screen = 1,
  [ValidateSet('tokyo', 'golf', 'boulevard', 'festival', 'mirror', 'planet', 'logo')][string]$Portal = 'tokyo',
  [switch]$All
)

# Same order and ports as PORTALS in shared/v2.ts.
$portals = [ordered]@{ tokyo = 5180; golf = 5181; boulevard = 5182; festival = 5183; mirror = 5184; planet = 5185; logo = 5186 }

$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$scrcpy = (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter 'Genymobile.scrcpy*' -Directory -ErrorAction SilentlyContinue |
  Get-ChildItem -Recurse -Filter scrcpy.exe | Select-Object -First 1).FullName
if (-not $scrcpy -and -not $All) { Write-Host 'Lipseste scrcpy: winget install Genymobile.scrcpy'; exit 1 }
$env:ADB = $adb   # one adb for both, or they keep killing each other's server

# 127.0.0.1, not localhost: Windows tries IPv6 first and loses 2 s there.
function Test-Portal { try { (Invoke-RestMethod 'http://127.0.0.1:5180/health' -TimeoutSec 5).ok } catch { $false } }
if (-not (Test-Portal)) {
  Write-Host 'Pornesc portalul...'
  Start-Process cmd -ArgumentList '/k', 'npm run demo' -WorkingDirectory "$PSScriptRoot\portal" -WindowStyle Minimized
  $until = (Get-Date).AddSeconds(90)
  while (-not (Test-Portal)) {
    if ((Get-Date) -gt $until) { Write-Host 'Portalul nu a pornit. Uita-te in fereastra lui.'; exit 1 }
    Start-Sleep 1
  }
}

$needed = if ($All) { $portals.Values } else { @($portals[$Portal]) }
foreach ($port in $needed) {
  try { [void](Invoke-RestMethod "http://127.0.0.1:$port/health" -TimeoutSec 5) }
  catch { Write-Host "Pe portul $port nu raspunde nimeni: ruleaza un portal vechi. Inchide fereastra lui (npm run demo) si porneste din nou."; exit 1 }
}

$usb = & $adb devices | Select-String '^\S+\s+device$' | Where-Object { $_ -notmatch ':5555' }
if ($usb) { foreach ($port in $portals.Values) { & $adb -d reverse tcp:$port tcp:$port | Out-Null } }

Write-Host 'Portalurile:'
foreach ($p in $portals.GetEnumerator()) { Write-Host ('  {0,-10} http://localhost:{1}' -f $p.Key, $p.Value) }

# Real pixels, whatever the Windows display scaling is.
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public class Win {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr w, int x, int y, int cx, int cy, bool paint);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int how);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  delegate bool Each(IntPtr w, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  public static bool Place(string start, string end, int x, int y, int cx, int cy) {
    bool done = false;
    EnumWindows((w, p) => {
      var s = new StringBuilder(200);
      GetWindowText(w, s, 200);
      var t = s.ToString();
      if (!IsWindowVisible(w) || !t.StartsWith(start) || !t.EndsWith(end)) return true;
      ShowWindow(w, 9);
      MoveWindow(w, x, y, cx, cy, true);
      done = true;
      return false;
    }, IntPtr.Zero);
    return done;
  }
}
'@
[void][Win]::SetProcessDPIAware()
Add-Type -AssemblyName System.Windows.Forms
$screens = @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { -not $_.Primary })
$display = $screens[[Math]::Min($Screen, $screens.Count) - 1]
$b = $display.Bounds

$browser = 'C:\Program Files\Google\Chrome\Application\chrome.exe', 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' |
  Where-Object { Test-Path $_ } | Select-Object -First 1
$busy = Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*Temp\nibi-portal"*' -and $_.CommandLine -notlike '*--type=*' }
$profileName = if ($busy -and -not $All) { "nibi-portal-$Portal" } else { 'nibi-portal' }
$flags = '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', '--autoplay-policy=no-user-gesture-required',
  # One profile keeps the brand, the photo places and the camera permission. Only when its Chrome is already open does a
  # second portal get its own: otherwise it would land in a tab over the first.
  "--user-data-dir=`"$env:TEMP\$profileName`""

if ($All) {
  # Four by two. One Chrome for all of them, so they share one connection to the graphics card; it ignores the
  # position of every window after the first, so each is moved once its page has put the portal's name in the title.
  $area = $display.WorkingArea
  $w = [int]($area.Width / 4); $h = [int]($area.Height / 2)
  $titles = @{ tokyo = 'Tokyo'; golf = 'Golf'; boulevard = 'Bulevard'; festival = 'Festival'; mirror = 'Oglinda'; planet = 'Planeta Kepra'; logo = 'Brand' }
  $i = 0
  foreach ($name in $portals.Keys) {
    $x = $area.X + ($i % 4) * $w; $y = $area.Y + [Math]::Floor($i / 4) * $h
    Start-Process $browser -ArgumentList (@("--app=http://localhost:$($portals[$name])/", "--window-position=$x,$y", "--window-size=$w,$h") + $flags)
    $until = (Get-Date).AddSeconds(15)
    while (-not [Win]::Place('Nibi Portal', $titles[$name], $x, $y, $w, $h)) {
      if ((Get-Date) -gt $until) { Write-Host "Nu gasesc fereastra $name, muta-o cu mana."; break }
      Start-Sleep -Milliseconds 300
    }
    $i++
  }
  Write-Host 'Gata. F intr-o fereastra o face pe tot ecranul.'
  exit 0
}

Start-Process $browser -ArgumentList (@('--kiosk', "http://localhost:$($portals[$Portal])/?mirror=1", "--window-position=$($b.X),$($b.Y)") + $flags)
Start-Sleep 3

# Same column the portal page leaves free with ?mirror=1.
$h = [int]($b.Height * 0.88); $w = [int]($h * 1080 / 2340)
$options = @('--always-on-top', '--window-borderless', '--stay-awake', '--no-audio', '--show-touches', '--max-fps=60', '--max-size=1600',
  '--background-color=#0E0B0C', '--window-title=Nibi', "--window-height=$h", "--window-width=$w",
  "--window-x=$($b.X + [int]($b.Height * 0.02))", "--window-y=$($b.Y + [int]($b.Height * 0.06))")
if ($Wireless) { $options += '--tcpip' }
elseif ($usb) { $options += '--select-usb' }
else { Write-Host 'Nu vad telefonul. Baga cablul si deblocheaza-l.'; exit 1 }
Write-Host 'Gata. Ca sa inchizi: Alt+F4 pe portal, apoi Ctrl+C aici.'
$phone = Start-Process $scrcpy -ArgumentList $options -PassThru -NoNewWindow
Start-Sleep 4
# The portal in front again, or the Windows taskbar stays on top of it. The phone is always on top anyway.
[void](New-Object -ComObject WScript.Shell).AppActivate('Nibi Portal')
$phone.WaitForExit()
