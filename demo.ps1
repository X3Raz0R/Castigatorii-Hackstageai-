# Starts the jury demo: the portal full screen, with the phone's live screen beside it.
#   .\demo.ps1             phone on the USB cable
#   .\demo.ps1 -Wireless   plug the phone in once, wait for its screen to show up, then pull the cable out
#   .\demo.ps1 -Screen 2   show it on the second display (projector)
# One page at http://localhost:5180 is every portal: keys 1, 3, 4 switch, and "Vezi live" on a phone brings its portal up.
param(
  [switch]$Wireless,
  [int]$Screen = 1
)

$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$scrcpy = (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter 'Genymobile.scrcpy*' -Directory -ErrorAction SilentlyContinue |
  Get-ChildItem -Recurse -Filter scrcpy.exe | Select-Object -First 1).FullName
if (-not $scrcpy) { Write-Host 'Lipseste scrcpy: winget install Genymobile.scrcpy'; exit 1 }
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

$usb = & $adb devices | Select-String '^\S+\s+device$' | Where-Object { $_ -notmatch ':5555' }
if ($usb) { & $adb -d reverse tcp:5180 tcp:5180 | Out-Null }

Write-Host 'Portalul: http://localhost:5180'

# Real pixels, whatever the Windows display scaling is.
Add-Type @'
using System.Runtime.InteropServices;
public class Win {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][Win]::SetProcessDPIAware()
Add-Type -AssemblyName System.Windows.Forms
$screens = @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { -not $_.Primary })
$display = $screens[[Math]::Min($Screen, $screens.Count) - 1]
$b = $display.Bounds

$browser = 'C:\Program Files\Google\Chrome\Application\chrome.exe', 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' |
  Where-Object { Test-Path $_ } | Select-Object -First 1
$flags = '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', '--autoplay-policy=no-user-gesture-required',
  # Its own profile keeps the brand, the photo places and the camera permission.
  "--user-data-dir=`"$env:TEMP\nibi-portal`""

Start-Process $browser -ArgumentList (@('--kiosk', 'http://localhost:5180/?mirror=1', "--window-position=$($b.X),$($b.Y)") + $flags)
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
