[CmdletBinding(SupportsShouldProcess=$true)]
param([switch]$Install,[string]$Restore)
. "$PSScriptRoot/local.ps1"
if(Get-Process obs64,Streamer.bot -ErrorAction SilentlyContinue){throw 'Save and exit OBS and Streamer.bot before installation'}
if($Restore){
 if($Install -or $Restore -notmatch '^sector36-[0-9-]+$'){throw 'Unexpected rollback identifier'}
 if($PSCmdlet.ShouldProcess($Restore,'Restore unchanged OBS and Streamer.bot settings from protected snapshot')){Invoke-LabStep {node tools/commission.js restore "$Lab/Backups/$Restore"}}
 return
}
$dest="$Lab/Backups/sector36-$(Get-Date -Format yyyyMMdd-HHmmss-fff)"
if(!$PSCmdlet.ShouldProcess($dest,'Snapshot OBS and Streamer.bot settings')){return}
New-LabDirectory $dest
Copy-Item -LiteralPath "$env:APPDATA/obs-studio/basic" -Destination "$dest/obs-basic" -Recurse
Copy-Item -LiteralPath "$(Split-Path $Bot -Parent)/data" -Destination "$dest/bot" -Recurse
Invoke-LabStep {node tools/commission.js stage $dest}
if($Install -and $PSCmdlet.ShouldProcess($dest,'Install tested OBS and bot integration')){
 Invoke-LabStep {node tools/commission.js install $dest}
 Invoke-LabStep {node tools/verify-local.js}
}
Write-Output "Snapshot $(Split-Path $dest -Leaf)"