<#
  deploy-frontend.ps1 - publish the Family Chores frontend to Cloudflare Pages.

  Run from anywhere:
    powershell -ExecutionPolicy Bypass -File C:\Applications\Personal\GitHub\Family-Chores\scripts\deploy-frontend.ps1

  Switches:
   -Rebuild   rebuild frontend\dist first (default: deploy the dist that is already there)
   -Worker    ALSO apply pending D1 migrations (remote) and deploy the Worker first
   -Commit    after a successful deploy, offer to git commit the source changes
#>
[CmdletBinding()]
param(
  [switch]$Rebuild,
  [switch]$Worker,
  [switch]$Commit
)

$ErrorActionPreference = 'Stop'
$RepoRoot = 'C:\Applications\Personal\GitHub\Family-Chores'
$Frontend = Join-Path $RepoRoot 'frontend'
$Dist     = Join-Path $Frontend 'dist'
$ApiBase  = 'https://family-chores-api.jlibertor.workers.dev'
$SiteUrl  = 'https://family-chores-cta.pages.dev'

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "    $msg" -ForegroundColor Yellow }

Set-Location $RepoRoot
Step "Working in $RepoRoot"

# --- 0. Worker + migrations (optional) ------------------------------------
if ($Worker) {
  Step 'Cloudflare login check'
  npx wrangler whoami
  if ($LASTEXITCODE -ne 0) { Warn 'Not logged in. Running "npx wrangler login".'; npx wrangler login }

  Step 'Pending D1 migrations (remote)'
  npx wrangler d1 migrations list family-chores --remote --config worker/wrangler.toml
  $answer = Read-Host 'Apply pending migrations and deploy the Worker? (yes/no)'
  if ($answer -ne 'yes') { Warn 'Skipping worker.'; }
  else {
    npx wrangler d1 migrations apply family-chores --remote --config worker/wrangler.toml
    if ($LASTEXITCODE -ne 0) { throw 'Migration failed - Worker NOT deployed.' }
    npm --workspace worker run deploy
    if ($LASTEXITCODE -ne 0) { throw 'Worker deploy failed.' }
    Ok 'Worker deployed.'
    try {
      $probe = Invoke-WebRequest -Uri "$ApiBase/api/fish-image/hook-clownfish.png" -UseBasicParsing -Method Head
      Ok "Worm & Hook art is live ($($probe.Headers['Content-Type']))"
    } catch { Warn "Could not fetch hook-clownfish.png from the API yet: $($_.Exception.Message)" }
  }
}

# --- 1. Build (optional) --------------------------------------------------
if ($Rebuild) {
  Step 'Rebuilding frontend (tsc -b + vite build)'
  $env:VITE_API_BASE_URL = $ApiBase
  npm --workspace frontend run build
  if ($LASTEXITCODE -ne 0) { throw 'Build failed - nothing deployed.' }
  Remove-Item Env:VITE_API_BASE_URL
}

# --- 2. Sanity-check the dist we are about to ship ------------------------
Step 'Checking frontend\dist'
if (-not (Test-Path (Join-Path $Dist 'index.html'))) {
  throw "No dist\index.html found. Re-run with -Rebuild."
}
$bundle = Get-ChildItem (Join-Path $Dist 'assets') -Filter 'index-*.js' | Select-Object -First 1
if (-not $bundle) { throw 'No JS bundle in dist\assets. Re-run with -Rebuild.' }
Ok "Bundle: $($bundle.Name)  ($([math]::Round($bundle.Length/1kb)) KB, built $($bundle.LastWriteTime))"

$hasConga = Select-String -Path $bundle.FullName -Pattern 'Test conga line' -Quiet
$hasApi   = Select-String -Path $bundle.FullName -Pattern ([regex]::Escape($ApiBase)) -Quiet
if ($hasConga) { Ok 'Conga/mermaid code present' } else { Warn 'Conga code NOT found in bundle - is this an old build?' }
if ($hasApi)   { Ok "API base baked in: $ApiBase" } else { Warn "API base URL NOT found in bundle - build without VITE_API_BASE_URL?" }

# --- 3. Deploy ------------------------------------------------------------
Step 'Cloudflare login check'
npx wrangler whoami
if ($LASTEXITCODE -ne 0) {
  Warn 'Not logged in. Running "npx wrangler login" - finish it in the browser, then this continues.'
  npx wrangler login
}

Step "Deploying $($bundle.Name) to Cloudflare Pages (family-chores, branch main)"
$answer = Read-Host 'Type "yes" to deploy'
if ($answer -ne 'yes') { Warn 'Aborted, nothing deployed.'; exit 0 }

npx wrangler pages deploy $Dist --project-name family-chores --branch main --commit-dirty=true
if ($LASTEXITCODE -ne 0) { throw 'Deploy failed.' }
Ok "Deployed. Live at $SiteUrl"

# --- 4. Verify what is live ------------------------------------------------
Step 'Verifying live bundle'
try {
  Start-Sleep -Seconds 5
  $html = (Invoke-WebRequest -Uri "$SiteUrl/?nocache=$(Get-Date -UFormat %s)" -UseBasicParsing).Content
  if ($html -match 'assets/(index-[A-Za-z0-9_-]+\.js)') {
    $live = $Matches[1]
    if ($live -eq $bundle.Name) { Ok "Live bundle matches: $live" }
    else { Warn "Live bundle is $live (expected $($bundle.Name)) - Pages may still be propagating; re-check in a minute." }
  }
} catch { Warn "Could not verify live site: $($_.Exception.Message)" }

# --- 5. Commit source (optional) ------------------------------------------
if ($Commit) {
  Step 'Git status (source only - migrations/avatars noise is CRLF, ignore it)'
  git status --short -- frontend/src frontend/test docs worker/src database/migrations scripts
  $msg = Read-Host 'Commit message (blank = skip commit)'
  if ($msg) {
    git add -- frontend/src frontend/test docs worker/src database/migrations scripts
    git commit -m $msg
    Ok 'Committed.'
    $answer = Read-Host 'git push? (yes/no)'
    if ($answer -eq 'yes') { git push }
  }
}

Step 'Done. Load the tank and expect a conga in 5-15 minutes.'
