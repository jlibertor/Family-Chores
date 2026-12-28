<#
  hatch-tonight.ps1  - make the pending egg hatch at a chosen time TONIGHT,
  putting it back in its shell first if it has already hatched, then
  (optionally) deploy the frontend + worker so the hatch ceremony plays.

  Written 2026-09-04 for the lobster (egg 12): Jeremy wanted it at 9:00 PM.

  Run from anywhere:
    powershell -ExecutionPolicy Bypass -File C:\Applications\Personal\GitHub\Family-Chores\scripts\hatch-tonight.ps1 -Deploy

  Switches:
    -At "21:00"   local (PC clock) time today, 24h. Default 21:00.
    -EggId 12     which egg. Default 12 (the lobster).
    -Deploy       afterwards run deploy-frontend.ps1 -Rebuild -Worker so the
                  ceremony is on the kiosk before the hatch.

  What it does to the database (one statement batch, all safe to re-run):
    1. deletes the 'hatched' event for this egg's creature, if any
    2. deletes that creature, if any            (back in the egg)
    3. sets hatch_after to the chosen minute, clears hatched_at/creature_id

  The worker's cron sweeps every 5 minutes from 6:00 PM to 9:55 PM Pacific, so
  any minute in that range pops on the minute even if nobody has the tank open.
#>
[CmdletBinding()]
param(
  [string]$At = '21:00',
  [int]$EggId = 12,
  [switch]$Deploy
)

$ErrorActionPreference = 'Stop'
$RepoRoot = 'C:\Applications\Personal\GitHub\Family-Chores'
$ApiBase  = 'https://family-chores-api.jlibertor.workers.dev'

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "    $msg" -ForegroundColor Yellow }

# --- when -------------------------------------------------------------------
$parts = $At.Split(':')
$local = Get-Date -Hour ([int]$parts[0]) -Minute ([int]$parts[1]) -Second 0 -Millisecond 0
if ($local -lt (Get-Date)) { throw "$At today is already in the past on this PC's clock ($(Get-Date -Format 'h:mm tt')). Pick a later time." }
$utc = $local.ToUniversalTime().ToString('yyyy-MM-dd HH:mm:ss')
Step "Egg $EggId will hatch at $($local.ToString('dddd h:mm tt')) local = $utc UTC"

# --- the write --------------------------------------------------------------
Set-Location (Join-Path $RepoRoot 'worker')
Step 'Cloudflare login check'
npx wrangler whoami
if ($LASTEXITCODE -ne 0) { Warn 'Not logged in. Running "npx wrangler login".'; npx wrangler login }

$sql = @"
DELETE FROM aquarium_events WHERE event_type = 'hatched' AND creature_id = (SELECT creature_id FROM aquarium_eggs WHERE id = $EggId AND creature_id IS NOT NULL);
DELETE FROM aquarium_creatures WHERE id = (SELECT creature_id FROM aquarium_eggs WHERE id = $EggId AND creature_id IS NOT NULL);
UPDATE aquarium_eggs SET hatch_after = '$utc', hatched_at = NULL, creature_id = NULL, updated_at = datetime('now') WHERE id = $EggId;
SELECT id, species_id, laid_at, hatch_after, hatched_at, creature_id FROM aquarium_eggs WHERE id = $EggId;
"@

Step 'Writing to production D1'
npx wrangler d1 execute family-chores --remote --command $sql
if ($LASTEXITCODE -ne 0) { throw 'D1 write failed  - nothing changed.' }

# --- verify through the public API (what the kiosk actually sees) ----------
Step 'Verifying through the API'
$aq = (Invoke-RestMethod -Uri "$ApiBase/api/aquarium").aquarium
$egg = $aq.eggs | Where-Object { $_.id -eq $EggId }
if (-not $egg) { throw "Egg $EggId is not pending in the API response  - check the D1 output above." }
if ($egg.hatch_after -ne $utc) { throw "API shows hatch_after = $($egg.hatch_after), expected $utc." }
Ok "API confirms: $($egg.species_id) egg $EggId hatches at $utc UTC ($($local.ToString('h:mm tt')) local)."
$lob = $aq.creatures | Where-Object { $_.species_id -eq $egg.species_id -and $_.growth_stage -eq 'baby' }
if ($lob) { Warn "A baby $($egg.species_id) is still in the tank (id $($lob.id))  - unexpected." } else { Ok "No early $($egg.species_id) in the tank. It is in the egg." }

# --- deploy the ceremony ----------------------------------------------------
if ($Deploy) {
  Step 'Deploying frontend + worker so the ceremony is live'
  & (Join-Path $RepoRoot 'scripts\deploy-frontend.ps1') -Rebuild -Worker
  Step 'Checking the live bundle for the ceremony'
  $html = (Invoke-WebRequest -Uri 'https://family-chores-cta.pages.dev/' -UseBasicParsing).Content
  if ($html -match 'assets/(index-[^"]+\.js)') {
    $js = (Invoke-WebRequest -Uri "https://family-chores-cta.pages.dev/assets/$($Matches[1])" -UseBasicParsing).Content
    if ($js -match 'hatch-stage') { Ok 'Live bundle has the hatch ceremony.' } else { Warn 'Live bundle does NOT contain the ceremony yet (Pages may still be propagating; refresh the kiosk in a minute).' }
  }
} else {
  Warn 'Skipped deploy (-Deploy not given). Without it the egg still hatches on time, but quietly  - no ceremony.'
}

Step 'Done'
Ok "Refresh the kiosk. The Egg watch card should read 'Hatching hour! Due at $($local.ToString('h:mm tt').ToLower())'."
