[CmdletBinding(SupportsShouldProcess=$true)]
param([switch]$Install,[switch]$Backup,[switch]$Repair,[switch]$PrepareOBS,[switch]$StageBot,[switch]$StoreRelayKey)
. "$PSScriptRoot/tools/local.ps1"
Show-LabPrograms
foreach($tool in @('node','npm.cmd','git','python')){Get-Command $tool | Select-Object -ExpandProperty Name}
if([int](node -p 'parseInt(process.versions.node)') -lt 24){throw 'Node 24+ required'}
if(!$PSCmdlet.ShouldProcess($Root,'Verify dependencies and test local staging')){return}
New-LabDirectory "$Lab/private"
if($Repair -or !(Test-Path node_modules/.bin/wrangler.cmd) -or !(Test-Path "$Lab/private/lock.hash") -or (Get-Content "$Lab/private/lock.hash") -ne (Get-FileHash package-lock.json).Hash){
 Invoke-LabStep {npm.cmd ci --no-fund}
 (Get-FileHash package-lock.json).Hash | Set-Content "$Lab/private/lock.hash"
}
Invoke-LabStep {node tools/verify.js}
Invoke-LabStep {npm.cmd run lint}
Invoke-LabStep {npm.cmd run typecheck}
Invoke-LabStep {npm.cmd test}
Invoke-LabStep {node test/d1.js}
Invoke-LabStep {npm.cmd run build}
Invoke-LabStep {node test/browser.js}
Invoke-LabStep {node test/overlay.js}
& "$PSScriptRoot/tools/audio.ps1"
if($StoreRelayKey){
 if(Test-Path "$Lab/private/relay.xml"){throw 'Relay key exists. Use a protected process environment to override.'}
 $secret=Read-Host 'KR36_OVERLAY_TOKEN from Worker secrets' -AsSecureString
 if($secret.Length -lt 48){throw 'Invalid key length'}
 $secret|Export-Clixml "$Lab/private/relay.xml"
}
if($Backup -or $PrepareOBS -or $StageBot){
 if(Get-Process obs64,Streamer.bot -ErrorAction SilentlyContinue){throw 'Close OBS and Streamer.bot before snapshot'}
 $dest="$Lab/Backups/v7-$(Get-Date -Format yyyyMMdd-HHmmss-fff)"
 New-LabDirectory $dest
 Copy-Item -LiteralPath "$env:APPDATA/obs-studio/basic" -Destination "$dest/obs-basic" -Recurse
 Copy-Item -LiteralPath "$(Split-Path $Bot -Parent)/data" -Destination "$dest/bot" -Recurse
 Invoke-LabStep {git bundle create "$dest/release.bundle" HEAD}
 if($Backup){
 Invoke-LabStep {& .\node_modules\.bin\wrangler.cmd d1 export kripton-lab-admin --remote --config admin/wrangler.toml --output "$dest/d1.sql" *> $null}
 Invoke-LabStep {node tools/rehearse.js "$dest/d1.sql"}
 }
 $hashes=Get-ChildItem $dest -File -Recurse | Get-FileHash
 $hashes|Export-Csv "$dest/manifest.csv" -NoTypeInformation
 if($PrepareOBS -or $StageBot){Invoke-LabStep {node tools/commission.js stage $dest}}
 Write-Output "Protected snapshot $dest"
}
if($Install){& "$Root/tools/switch.ps1" -Install}
Write-Output 'Local checks passed. Run CHECK_STREAM_READY.cmd for live checks.'
