# Installs the standalone `dummie` binary on Windows (no Node.js needed).
#
#   irm https://raw.githubusercontent.com/sondoannam/dummy-tools/main/install.ps1 | iex
#
# Environment:
#   DUMMIE_VERSION      release to install, e.g. 2.0.0 (default: the newest)
#   DUMMIE_INSTALL_DIR  where to put dummie.exe (default: %LOCALAPPDATA%\Programs\dummie)
#   DUMMIE_RELEASE_URL  base URL or local folder holding the release files (for tests and mirrors)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Repo = 'sondoannam/dummy-tools'
$InstallDir = if ($env:DUMMIE_INSTALL_DIR) { $env:DUMMIE_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\dummie' }

$arch = switch ($env:PROCESSOR_ARCHITECTURE) {
  'AMD64' { 'x64' }
  'ARM64' { 'arm64' }
  default { throw "dummie install: no binary for $($env:PROCESSOR_ARCHITECTURE); install with npm instead: npm install -g dummie-tools" }
}
# A 32-bit or emulated PowerShell can report another architecture: ask the OS.
if ($env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { $arch = 'arm64' }

$asset = "dummie-windows-$arch.zip"
if ($env:DUMMIE_RELEASE_URL) {
  $base = $env:DUMMIE_RELEASE_URL
} elseif ($env:DUMMIE_VERSION) {
  $base = "https://github.com/$Repo/releases/download/v$($env:DUMMIE_VERSION -replace '^v', '')"
} else {
  # The newest CLI release. The desktop app has releases of its own (desktop-v*),
  # so take the newest v* tag rather than trust GitHub's "latest", which is the
  # fallback when GitHub cannot be asked.
  $tag = $null
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $releases = Invoke-RestMethod -UseBasicParsing -Uri "https://api.github.com/repos/$Repo/releases?per_page=30"
    $tag = $releases |
      Where-Object { -not $_.draft -and -not $_.prerelease -and $_.tag_name -match '^v\d' } |
      Select-Object -First 1 -ExpandProperty tag_name
  } catch {
    $tag = $null
  }
  if ($tag) {
    $base = "https://github.com/$Repo/releases/download/$tag"
  } else {
    $base = "https://github.com/$Repo/releases/latest/download"
  }
}

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("dummie-" + [System.Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null

function Get-ReleaseFile([string]$Name) {
  $dest = Join-Path $tmp $Name
  if (Test-Path -LiteralPath $base -PathType Container) {
    Copy-Item -LiteralPath (Join-Path $base $Name) -Destination $dest
  } else {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$Name" -OutFile $dest
  }
  return $dest
}

try {
  Write-Host "Downloading $asset"
  $zip = Get-ReleaseFile $asset
  $sums = Get-ReleaseFile 'SHA256SUMS'

  $expected = $null
  foreach ($line in Get-Content -LiteralPath $sums) {
    $parts = $line -split '\s+', 2
    if ($parts.Count -eq 2 -and $parts[1].TrimStart('*') -eq $asset) { $expected = $parts[0].ToLowerInvariant() }
  }
  if (-not $expected) { throw "dummie install: $asset is not listed in SHA256SUMS" }
  $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($expected -ne $actual) { throw "dummie install: checksum mismatch for $asset (expected $expected, got $actual)" }

  Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force
  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
  $exe = Join-Path $InstallDir 'dummie.exe'
  Move-Item -LiteralPath (Join-Path $tmp 'dummie.exe') -Destination $exe -Force

  $version = & $exe --version
  Write-Host "Installed dummie $version to $exe"

  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $entries = if ($userPath) { $userPath -split ';' } else { @() }
  if ($entries -notcontains $InstallDir) {
    $newPath = if ($userPath) { "$userPath;$InstallDir" } else { $InstallDir }
    [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
    Write-Host "Added $InstallDir to your user PATH. Open a new terminal to run ``dummie``."
  }
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
