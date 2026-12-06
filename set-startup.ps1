param(
  [string]$UserDataDir = "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\User Data",
  [switch]$Force,
  [switch]$NoRestart,
  [switch]$AssumeClosed
)

$ErrorActionPreference = 'Stop'
$StartupUrl = 'file:///C:/Codes/Home%20Page/index.html'

function Fail([string]$Message) {
  [Console]::Error.WriteLine("Bellion setup failed: $Message")
  exit 1
}

try {
  $brave = Get-Process brave -ErrorAction SilentlyContinue
  if ($brave -and -not $AssumeClosed) {
    if (-not $Force) { Fail 'Brave is running. Close it first, or use -Force.' }
    foreach ($process in $brave) { $process.CloseMainWindow() | Out-Null }
    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $deadline -and (Get-Process brave -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 250 }
    if (Get-Process brave -ErrorAction SilentlyContinue) { Stop-Process -Name brave -Force -ErrorAction SilentlyContinue }
  }

  if (-not (Test-Path -LiteralPath $UserDataDir -PathType Container)) { Fail "User Data directory not found: $UserDataDir" }
  $profileName = 'Default'
  $localStatePath = Join-Path $UserDataDir 'Local State'
  if (Test-Path -LiteralPath $localStatePath -PathType Leaf) {
    try {
      $localState = Get-Content -LiteralPath $localStatePath -Raw | ConvertFrom-Json
      if ($localState.profile.last_used) { $profileName = [string]$localState.profile.last_used }
    } catch { Fail "Could not parse Local State: $localStatePath" }
  }
  $profileDir = Join-Path $UserDataDir $profileName
  $prefsPath = Join-Path $profileDir 'Preferences'
  if (-not (Test-Path -LiteralPath $prefsPath -PathType Leaf)) {
    if ($profileName -ne 'Default') { $profileName = 'Default'; $profileDir = Join-Path $UserDataDir $profileName; $prefsPath = Join-Path $profileDir 'Preferences' }
  }
  if (-not (Test-Path -LiteralPath $prefsPath -PathType Leaf)) { Fail "Preferences file not found: $prefsPath" }

  try { $prefs = Get-Content -LiteralPath $prefsPath -Raw | ConvertFrom-Json } catch { Fail "Could not parse Preferences: $prefsPath" }
  if (-not $prefs.session) { $prefs | Add-Member -MemberType NoteProperty -Name session -Value ([pscustomobject]@{}) }
  if (-not $prefs.session.startup_urls) { $prefs.session | Add-Member -MemberType NoteProperty -Name startup_urls -Value @() }
  if (-not ($prefs.session.PSObject.Properties.Name -contains 'restore_on_startup')) {
    $prefs.session | Add-Member -MemberType NoteProperty -Name restore_on_startup -Value 4
  }
  $urls = @($prefs.session.startup_urls | ForEach-Object { [string]$_ })
  if ($urls -notcontains $StartupUrl) { $urls += $StartupUrl }
  $prefs.session.startup_urls = $urls
  $prefs.session.restore_on_startup = 4

  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $backupPath = "$prefsPath.bellion-backup-$stamp.json"
  Copy-Item -LiteralPath $prefsPath -Destination $backupPath -ErrorAction Stop
  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($prefsPath, ($prefs | ConvertTo-Json -Depth 100), $encoding)
  Write-Output "Bellion startup configured: $prefsPath"
  Write-Output 'Verify at brave://settings/onStartup'
  if (-not $NoRestart) { Start-Process brave 'brave://settings/onStartup' }
  exit 0
} catch { Fail $_.Exception.Message }
