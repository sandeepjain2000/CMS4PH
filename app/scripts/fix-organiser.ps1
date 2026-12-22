<#
.SYNOPSIS
  Gives the Teams organiser account a licence that includes Microsoft Teams, optionally repairs the Teams
  application access policy, and optionally watches until Microsoft creates meetings again.

.DESCRIPTION
  Why: Microsoft only creates Teams meetings for a licensed organiser. The account shows "Unlicensed", and
  every create then fails with InternalServerError 9037.

  You sign in as a Microsoft 365 admin (Global admin or License admin) when asked. Nothing secret is stored.
  The script only ASSIGNS a licence you already own. It cannot buy one: if none is free, it says where to get one.

.EXAMPLE
  # from the app folder: look first, change nothing
  .\scripts\fix-organiser.ps1 -DryRun

.EXAMPLE
  # do everything: licence, then access policy, then wait until meetings work
  .\scripts\fix-organiser.ps1 -Policy -Watch

.EXAMPLE
  # choose the licence yourself (names are listed by -DryRun)
  .\scripts\fix-organiser.ps1 -SkuPartNumber O365_BUSINESS_ESSENTIALS
#>
[CmdletBinding()]
param(
  [string]$User = 'organizer@placementhub.onmicrosoft.com',
  [string]$Tenant = 'bf408acd-af3e-41e9-8bbf-5e842c699c30',
  [string]$SkuPartNumber = '',        # empty = pick the best free licence that includes Teams
  [string]$UsageLocation = 'IN',      # a licence cannot be assigned without one
  [switch]$DryRun,                    # show what would happen, change nothing
  [switch]$Policy,                    # also check/repair the Teams application access policy
  [switch]$Watch                      # afterwards, retry creating a test meeting every minute (up to 60)
)
$ErrorActionPreference = 'Stop'
$appDir = Split-Path -Parent $PSScriptRoot
function Step($n, $t) { Write-Host "`n[$n] $t" -ForegroundColor Cyan }
function Ok($t)   { Write-Host "    OK    $t" -ForegroundColor Green }
function Warn($t) { Write-Host "    NOTE  $t" -ForegroundColor Yellow }
function Bad($t)  { Write-Host "    FAIL  $t" -ForegroundColor Red }

# Values from ms-teams.config.json when present (ids only, no secrets are read or printed)
$cfgPath = Join-Path $appDir 'ms-teams.config.json'
$cfg = if (Test-Path $cfgPath) { Get-Content $cfgPath -Raw | ConvertFrom-Json } else { $null }
$clientId   = if ($cfg) { $cfg.entraApp.clientId } else { '80e049ac-f3a6-4402-8c07-c0907ab6f642' }
$objectId   = if ($cfg) { $cfg.organiser.objectId } else { '13056461-50f4-4e11-a061-07d80494901a' }
$policyName = if ($cfg -and $cfg.teamsApplicationAccessPolicy.name) { $cfg.teamsApplicationAccessPolicy.name } else { 'PlacementHubMeetingPolicy' }

function Need-Module($name) {
  if (-not (Get-Module -ListAvailable -Name $name)) {
    Write-Host "    installing PowerShell module $name (one time, current user)..."
    Install-Module $name -Scope CurrentUser -Force -AllowClobber -Repository PSGallery
  }
  Import-Module $name -ErrorAction Stop
}

# ---------------------------------------------------------------- 1. licence
Step 1 "Sign in to Microsoft 365 as an admin and look at $User"
foreach ($m in 'Microsoft.Graph.Authentication','Microsoft.Graph.Users','Microsoft.Graph.Users.Actions','Microsoft.Graph.Identity.DirectoryManagement') { Need-Module $m }
Connect-MgGraph -TenantId $Tenant -Scopes 'User.ReadWrite.All','Organization.Read.All' -NoWelcome
$u = Get-MgUser -UserId $User -Property Id,DisplayName,UserPrincipalName,UsageLocation,AccountEnabled,AssignedLicenses
Ok "$($u.DisplayName) ($($u.UserPrincipalName)), account enabled: $($u.AccountEnabled), usage location: '$($u.UsageLocation)'"
if ($u.Id -ne $objectId) { Warn "object id is $($u.Id), not the $objectId in ms-teams.config.json / MS_ORGANIZER_ID. Update MS_ORGANIZER_ID if this is the organiser you use." }

$skus = Get-MgSubscribedSku -All
$have = $u.AssignedLicenses | ForEach-Object { $id = $_.SkuId; ($skus | Where-Object SkuId -eq $id).SkuPartNumber }
if ($have) { Ok "already licensed with: $($have -join ', ')" } else { Warn 'the account has NO licence (this is why meetings fail)' }

Step 2 'Licences this tenant owns that include Microsoft Teams'
$rows = foreach ($s in $skus) {
  $plans = $s.ServicePlans | Where-Object { $_.ProvisioningStatus -ne 'Disabled' } | ForEach-Object ServicePlanName
  [pscustomobject]@{
    SkuPartNumber = $s.SkuPartNumber; Status = $s.CapabilityStatus
    Free = ($s.PrepaidUnits.Enabled - $s.ConsumedUnits); Teams = ($plans -contains 'TEAMS1')
    OneDrive = [bool]($plans | Where-Object { $_ -match 'SHAREPOINT|ONEDRIVE' }); SkuId = $s.SkuId
  }
}
$rows | Sort-Object { -not $_.Teams } | Format-Table SkuPartNumber,Status,Free,Teams,OneDrive -AutoSize | Out-String | Write-Host
$usable = $rows | Where-Object { $_.Teams -and $_.Status -eq 'Enabled' -and $_.Free -gt 0 }
$off = $rows | Where-Object { $_.Status -ne 'Enabled' }
if ($off) {
  Warn ("Not active: " + (($off | ForEach-Object { "$($_.SkuPartNumber) ($($_.Status))" }) -join ', ') + '. A suspended or expired subscription gives no seats, and its Teams/OneDrive columns show False because its plans are switched off.')
  Warn 'Reactivate or buy it: https://admin.microsoft.com/#/subscriptions  (Billing > Your products). One seat is enough: only the organiser needs a licence; judges and students join as guests.'
}

if ($have -and ($rows | Where-Object { $have -contains $_.SkuPartNumber -and $_.Teams })) {
  Ok 'the organiser already has a licence that includes Teams: nothing to assign'
} else {
  $pick = $null
  if ($SkuPartNumber) {
    $pick = $rows | Where-Object SkuPartNumber -eq $SkuPartNumber | Select-Object -First 1
    if (-not $pick) { Bad "no licence named $SkuPartNumber in this tenant. Names are in the table above."; exit 1 }
    if ($pick.Free -le 0) { Bad "$SkuPartNumber has no free seat."; exit 1 }
  } else {
    $prefer = 'O365_BUSINESS_ESSENTIALS','O365_BUSINESS_PREMIUM','SPB','STANDARDPACK','ENTERPRISEPACK','SPE_E3','SPE_E5'
    foreach ($p in $prefer) { $pick = $usable | Where-Object SkuPartNumber -eq $p | Select-Object -First 1; if ($pick) { break } }
    if (-not $pick) { $pick = $usable | Sort-Object { -[int]$_.OneDrive } | Select-Object -First 1 }
  }
  if (-not $pick) {
    Bad 'this tenant has no free licence that includes Microsoft Teams.'
    Write-Host '    A licence has to be bought or a trial started first (PowerShell cannot do that):'
    Write-Host '    https://admin.microsoft.com/#/catalog   (Microsoft 365 Business Basic, or a trial of it)'
    Write-Host '    then run this script again.'
    exit 1
  }
  Step 3 "Assign $($pick.SkuPartNumber) to $User"
  if (-not $pick.OneDrive) { Warn 'this licence has no OneDrive/SharePoint plan: meetings work, but recordings need OneDrive (Business Basic or higher).' }
  if ($DryRun) {
    Warn "DRY RUN: would set usage location '$UsageLocation' (if empty) and assign $($pick.SkuPartNumber). Nothing changed."
  } else {
    if (-not $u.UsageLocation) { Update-MgUser -UserId $u.Id -UsageLocation $UsageLocation; Ok "usage location set to $UsageLocation" }
    Set-MgUserLicense -UserId $u.Id -AddLicenses @(@{ SkuId = $pick.SkuId }) -RemoveLicenses @() | Out-Null
    Ok "licence $($pick.SkuPartNumber) assigned"
  }
}

if (-not $DryRun) {
  Step 4 'Verify what Microsoft now shows for the account'
  $d = Get-MgUserLicenseDetail -UserId $u.Id
  foreach ($l in $d) {
    $t = $l.ServicePlans | Where-Object { $_.ServicePlanName -in 'TEAMS1','EXCHANGE_S_STANDARD','SHAREPOINTSTANDARD','SHAREPOINTWAC','ONEDRIVE_BASIC' }
    Ok "$($l.SkuPartNumber): " + (($t | ForEach-Object { "$($_.ServicePlanName)=$($_.ProvisioningStatus)" }) -join ', ')
  }
  Warn 'Teams can take from a few minutes to a few hours to provision after a licence is assigned.'
}

# ---------------------------------------------------------------- 2. access policy (optional)
if ($Policy) {
  Step 5 "Teams application access policy $policyName"
  Need-Module 'MicrosoftTeams'
  Connect-MicrosoftTeams -TenantId $Tenant | Out-Null
  $pol = $null; try { $pol = Get-CsApplicationAccessPolicy -Identity $policyName } catch { }
  if ($DryRun) { Warn "DRY RUN: policy exists: $([bool]$pol); would make sure it lists app $clientId and is granted to $objectId." }
  else {
    if (-not $pol) { New-CsApplicationAccessPolicy -Identity $policyName -AppIds $clientId -Description 'PlacementHub Competitions online meetings' | Out-Null; Ok 'policy created' }
    elseif ($pol.AppIds -notcontains $clientId) { Set-CsApplicationAccessPolicy -Identity $policyName -AppIds @{ Add = $clientId } | Out-Null; Ok 'app added to the policy' }
    else { Ok "policy already lists the app $clientId" }
    Grant-CsApplicationAccessPolicy -PolicyName $policyName -Identity $objectId
    Ok "policy granted to $objectId (can take up to 30 minutes to apply)"
  }
}

# ---------------------------------------------------------------- 3. wait for Microsoft (optional)
if ($Watch -and -not $DryRun) {
  Step 6 'Waiting until Microsoft creates a Teams meeting again (up to 60 minutes, Ctrl+C to stop)'
  Push-Location $appDir
  try { node scripts/meeting-runner.mjs --graph-only --watch 60; if ($LASTEXITCODE -eq 0) { Write-Host "`nIt works. Next: npm run test:meeting   (full test through the app)" -ForegroundColor Green } }
  finally { Pop-Location }
} else {
  Write-Host "`nNext: from the app folder run   npm run test:meeting -- --graph-only --watch 60   (it stops as soon as it works)" -ForegroundColor Cyan
}
