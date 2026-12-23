<#
.SYNOPSIS
  Lets the CMS website upload files straight to the S3 bucket (CORS), then proves it works.

.DESCRIPTION
  Why: without this, browsers cannot upload straight to S3, so the app sends files through its own server, and Vercel
  allows only 4.5 MB per request. Files between 4.5 MB and 25 MB (for example a PowerPoint deck) then fail.

  What it does: adds one CORS rule to the bucket that allows PUT, GET and HEAD from the CMS website and from localhost.
  The bucket stays private. Rules already on the bucket are kept (the CMS rule is added or refreshed).

  It must run with AWS admin rights: the app's own AWS user is not allowed to change bucket settings (that is right).
  Needed permissions: s3:GetBucketCORS and s3:PutBucketCORS on the bucket.

.EXAMPLE
  # simplest: it asks for an admin access key and secret, uses them for this run only, writes nothing to disk
  .\scripts\set-s3-cors.ps1 -Prompt

.EXAMPLE
  # an AWS CLI profile you already have
  .\scripts\set-s3-cors.ps1 -Profile my-admin-profile

.EXAMPLE
  # only test whether the bucket already allows the website (changes nothing, needs no AWS login)
  .\scripts\set-s3-cors.ps1 -CheckOnly
#>
[CmdletBinding()]
param(
  [string]$Bucket = 'placementhub-prod-ap-south-1-947927348471-ap-south-1-an',
  [string]$Region = 'ap-south-1',
  [string]$Profile = '',
  [switch]$Prompt,
  [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
$Origin = 'https://competition-management-ten.vercel.app'
$RuleId = 'cms-competitions-uploads'
function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }

# Ask the bucket the way a browser does: "may this website PUT a file to you?"
function Test-Preflight {
  $url = "https://$Bucket.s3.$Region.amazonaws.com/competitions/cors-check.txt"
  $h = & curl.exe -s -o NUL -D - -X OPTIONS -H "Origin: $Origin" -H 'Access-Control-Request-Method: PUT' -H 'Access-Control-Request-Headers: content-type' $url 2>&1 | Out-String
  return [bool]($h -match ('(?im)^access-control-allow-origin:\s*' + [regex]::Escape($Origin)))
}

if ($CheckOnly) {
  if (Test-Preflight) { Say "OK: the bucket allows uploads from $Origin" Green; exit 0 }
  Say "NOT YET: the bucket does not allow uploads from $Origin. Run:  .\scripts\set-s3-cors.ps1 -Prompt" Yellow; exit 1
}

$added = @()
try {
  if ($Prompt) {
    Say 'Enter an AWS admin access key. It is used for this run only and is not saved.' Cyan
    $id = (Read-Host 'Access key ID (starts with AKIA or ASIA)').Trim()
    $secret = [System.Net.NetworkCredential]::new('', (Read-Host 'Secret access key' -AsSecureString)).Password.Trim()
    $env:AWS_ACCESS_KEY_ID = $id; $env:AWS_SECRET_ACCESS_KEY = $secret; $added += 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'
    $tok = (Read-Host 'Session token (press Enter if there is none)').Trim()
    if ($tok) { $env:AWS_SESSION_TOKEN = $tok; $added += 'AWS_SESSION_TOKEN' }
  }
  $aws = @('--region', $Region, '--no-cli-pager'); if ($Profile) { $aws += @('--profile', $Profile) }
  function Invoke-AwsCli { $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'; try { $o = & aws @aws @args 2>&1 | Out-String; $code = $LASTEXITCODE; if ($o -match '(?s)(An error occurred.*)$') { $o = $Matches[1] } } finally { $ErrorActionPreference = $prev }; return @{ Code = $code; Out = $o.Trim() } }

  Say '[1/4] Who am I?' Cyan
  $who = Invoke-AwsCli sts get-caller-identity --query Arn --output text
  if ($who.Code) { Say "      FAIL  $($who.Out)" Red; Say '      Check the key, or the profile name.' Yellow; exit 1 }
  Say "      $($who.Out)"
  if ($who.Out -match 'user/placementhub-app') { Say '      NOTE  this is the CMS app user. It cannot change bucket settings, so expect "access denied" below.' Yellow }

  Say '[2/4] Current CORS rules on the bucket' Cyan
  $cur = Invoke-AwsCli s3api get-bucket-cors --bucket $Bucket --output json
  $rules = @()
  if ($cur.Code -eq 0) { $rules = @(($cur.Out | ConvertFrom-Json).CORSRules) | Where-Object { $_.ID -ne $RuleId }; Say "      $($rules.Count) other rule(s) kept" }
  elseif ($cur.Out -match 'NoSuchCORSConfiguration') { Say '      none yet' }
  else { Say "      FAIL  $($cur.Out)" Red; Say '      This account needs s3:GetBucketCORS on the bucket.' Yellow; exit 1 }

  Say '[3/4] Adding the CMS rule' Cyan
  $ours = [ordered]@{ ID = $RuleId; AllowedOrigins = @($Origin, 'http://localhost:3000'); AllowedMethods = @('PUT', 'GET', 'HEAD'); AllowedHeaders = @('*'); ExposeHeaders = @('ETag'); MaxAgeSeconds = 3600 }
  $json = (@{ CORSRules = @($rules) + @($ours) } | ConvertTo-Json -Depth 6 -Compress)
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('cors-' + [guid]::NewGuid().ToString('N') + '.json')
  Set-Content -Path $tmp -Value $json -Encoding ascii
  try { $put = Invoke-AwsCli s3api put-bucket-cors --bucket $Bucket --cors-configuration ('file://' + ($tmp -replace '\\', '/')) } finally { Remove-Item $tmp -ErrorAction SilentlyContinue }
  if ($put.Code) {
    Say "      FAIL  $($put.Out)" Red
    if ($put.Out -match 'AccessDenied') { Say '      This account is not allowed to change the bucket. Use an admin key (permission s3:PutBucketCORS).' Yellow }
    exit 1
  }
  Say '      saved' Green

  Say '[4/4] Checking it works, the way a browser asks' Cyan
  Start-Sleep -Seconds 3
  if (Test-Preflight) { Say "      OK: uploads from $Origin are now allowed." Green; Say "`nDone. Large files (up to 25 MB) now upload straight to S3." Green; exit 0 }
  Say '      Saved, but the check did not pass yet. S3 can take a minute: run  .\scripts\set-s3-cors.ps1 -CheckOnly' Yellow; exit 2
}
finally {
  foreach ($n in $added) { Remove-Item "Env:$n" -ErrorAction SilentlyContinue }   # the key never outlives this run
}
