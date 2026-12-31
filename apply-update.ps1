# Dairy Pro update: spoilt milk, Shop, Shop Attendant role, shop reports.
#
# HOW TO RUN (PowerShell, from your project folder - the one that contains
# the "server" and "client" folders):
#
#     powershell -ExecutionPolicy Bypass -File .\apply-update.ps1
#
# It checks everything first, backs up every file it replaces, and only then
# copies the new files in. It never runs "git add ." and it asks before it
# commits or pushes.

$ErrorActionPreference = 'Continue'
$root   = (Get-Location).Path
$update = Join-Path $root 'update'

function Fail($msg) {
  Write-Host ""
  Write-Host "STOPPED: $msg" -ForegroundColor Red
  Write-Host "Nothing has been committed or pushed." -ForegroundColor Red
  exit 1
}

# --- 1. Are we in the right place? ------------------------------------------
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail "git is not installed or not on the PATH." }
if (-not (Test-Path (Join-Path $root 'server\server.js')))   { Fail "Run this from your project folder (the one containing 'server' and 'client'). I can't find server\server.js here." }
if (-not (Test-Path (Join-Path $root 'client\src\App.jsx'))) { Fail "I can't find client\src\App.jsx here. Run this from your project folder." }
if (-not (Test-Path (Join-Path $root '.git')))               { Fail "This folder is not a git repository." }
if (-not (Test-Path $update))                                { Fail "The 'update' folder is missing. Extract dairy-update.zip into your project folder first." }
if (-not (Test-Path (Join-Path $root 'update-manifest.txt'))) { Fail "update-manifest.txt is missing. Extract the whole zip into your project folder." }

$files = @(Get-ChildItem -Path $update -Recurse -File | ForEach-Object { $_.FullName.Substring($update.Length + 1) })
Write-Host "The update contains $($files.Count) files."

# --- 2. Bring the project up to date with GitHub ----------------------------
Write-Host "Pulling the latest code from GitHub..."
git pull --ff-only
if ($LASTEXITCODE -ne 0) { Fail "git pull failed. Commit or undo your local changes, then run this again." }

# --- 3. Make sure nothing you've changed would be overwritten ----------------
$manifest = @{}
Get-Content (Join-Path $root 'update-manifest.txt') | ForEach-Object {
  if ($_ -match '^([0-9a-f]{40}) (.+)$') { $manifest[$Matches[2]] = $Matches[1] }
}

$existing = @($files | Where-Object { Test-Path (Join-Path $root $_) })
$paths    = @($existing | ForEach-Object { $_ -replace '\\', '/' })

if ($paths.Count -gt 0) {
  $dirty = @(git status --porcelain -- $paths)
  if ($dirty.Count -gt 0) {
    Write-Host ""
    Write-Host "These files have changes that are not committed yet, and the update would overwrite them:" -ForegroundColor Yellow
    $dirty | ForEach-Object { Write-Host "   $_" }
    Fail "Commit (or undo) those changes first, then run this again."
  }
}

$changedSince = @()
foreach ($p in $paths) {
  $head = (git rev-parse "HEAD:$p" 2>$null)
  if (-not $manifest.ContainsKey($p))      { $changedSince += "$p  (exists on your side but is not one this update replaces)" }
  elseif ($head -ne $manifest[$p])         { $changedSince += "$p  (changed on GitHub after this update was prepared)" }
}
if ($changedSince.Count -gt 0) {
  Write-Host ""
  Write-Host "These files are not the versions this update was built from:" -ForegroundColor Yellow
  $changedSince | ForEach-Object { Write-Host "   $_" }
  Fail "Send me the list above and I'll rebuild the update on top of your latest code."
}

# --- 4. Back up everything that will be replaced -----------------------------
$stamp  = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $root "backup-$stamp"
foreach ($f in $existing) {
  $dest = Join-Path $backup $f
  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
  Copy-Item -Path (Join-Path $root $f) -Destination $dest -Force
}
Write-Host "Backed up $($existing.Count) files to $backup"

# keep the helper files and backups out of git (a local setting only; nothing is committed)
$excludeFile = Join-Path $root '.git\info\exclude'
foreach ($line in @('backup-*/', 'update/', 'update-manifest.txt', 'dairy-update.zip', 'apply-update.ps1')) {
  $has = $false
  if (Test-Path $excludeFile) { $has = [bool](Select-String -Path $excludeFile -SimpleMatch -Pattern $line -Quiet) }
  if (-not $has) { Add-Content -Path $excludeFile -Value $line }
}

# --- 5. Copy the new and updated files in -----------------------------------
foreach ($f in $files) {
  $dest = Join-Path $root $f
  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
  Copy-Item -Path (Join-Path $update $f) -Destination $dest -Force
}
Write-Host "Copied $($files.Count) files into your project." -ForegroundColor Green

Write-Host ""
Write-Host "What changed:"
git status --short -- server client

# --- 6. Commit and push: server first, then the website ----------------------
$serverFiles = @($files | Where-Object { $_ -like 'server\*' } | ForEach-Object { $_ -replace '\\', '/' })
$clientFiles = @($files | Where-Object { $_ -like 'client\*' } | ForEach-Object { $_ -replace '\\', '/' })

Write-Host ""
$answer = Read-Host "Commit and push now? The server part goes first. (Y/N)"
if ($answer -notmatch '^[Yy]') {
  Write-Host "OK. Nothing was committed. The files are updated on your computer."
  Write-Host "When you are ready, commit them yourself. Use 'git add server' then 'git add client' (not 'git add .')."
  exit 0
}

git add -- $serverFiles
git commit -m "Spoilt milk, Shop, Shop Attendant role, shop reports (server)" -- $serverFiles
if ($LASTEXITCODE -ne 0) { Fail "The server commit failed." }
git push
if ($LASTEXITCODE -ne 0) { Fail "The server push failed." }

Write-Host ""
Write-Host "Server pushed." -ForegroundColor Green
Write-Host "Open Render and wait until the new deploy says LIVE (check its log shows the server running)."
Read-Host "When Render shows Live, press Enter to push the website part"

git add -- $clientFiles
git commit -m "Spoilt Milk tab, Shop, Shop Attendant role, shop reports (client)" -- $clientFiles
if ($LASTEXITCODE -ne 0) { Fail "The client commit failed." }
git push
if ($LASTEXITCODE -ne 0) { Fail "The client push failed." }

Remove-Item -Recurse -Force $update
Write-Host ""
Write-Host "Done. Vercel deploys next. When it says Ready, hard refresh with Ctrl+Shift+R." -ForegroundColor Green
Write-Host "Your old versions are in $backup if you ever need them."
