param()
. "$PSScriptRoot/tools/local.ps1"
$issues=New-Object System.Collections.Generic.List[string]
Show-LabPrograms
function Test-LabGate([string]$Label,[scriptblock]$Test){
 try{if(& $Test){Write-Output "PASS $Label";return}}catch{}
 $issues.Add($Label); Write-Output "BLOCKED $Label"
}
Test-LabGate 'Worker health' { (Invoke-RestMethod "$Worker/health" -TimeoutSec 8).ok -eq $true }
Test-LabGate 'Pages hashes and private exclusions' {node tools/public-check.js | Out-Host; $LASTEXITCODE -eq 0}
Test-LabGate 'Installed action, command triggers and OBS routes' {node tools/verify-local.js | Out-Host; $LASTEXITCODE -eq 0}
Test-LabGate 'OBS running' { Get-Process obs64 -ErrorAction Stop }
Test-LabGate 'Streamer.bot running' { Get-Process Streamer.bot -ErrorAction Stop }
Test-LabGate 'OBS browser sources, audio files and authenticated relay' {
 $r=Invoke-RestMethod 'http://127.0.0.1:17336/status' -TimeoutSec 3
 $r.online -and $r.chatEnabled -and $r.echoFilter -and $r.alertsEnabled -and $r.soundEnabled -and $r.audio -and $r.connected -and $r.chat -and $r.release -eq '7.2.0' -and $r.channels -contains 'all' -and $r.channels -contains 'chat' -and $r.rendered.rig
}
$state=$null
try{$state=Get-LabStatus}catch{}
Test-LabGate 'Worker relay credential and D1 schema' { $state.schema -eq 10 -and $state.release -eq '7.2.0' -and $state.ownerConfigured -and $state.deployment }
Test-LabGate 'Ledger and safety' { $state -and $state.drift -eq 0 -and !$state.config.frozen -and !$state.config.safe -and $state.config.mode -eq 'normal' }
Test-LabGate 'Twitch channel identity via Helix' { $state.twitch.verified }
Test-LabGate 'Bot and OBS heartbeats' { $state.bot -and $state.botRelease -eq $state.release -and $state.obs }
Test-LabGate 'Capsule, experiment, HUD and sound' { $state.config.flags.capsule -and $state.config.flags.experiment -and $state.config.flags.overlay -and $state.config.overlay.hud -and !$state.config.overlay.mute -and !$state.config.overlay.pause }
Test-LabGate 'Delivery queue' { $state -and $state.queue -eq 0 -and !($state.pending|Where-Object status -eq uncertain) }
Test-LabGate 'Owner OAuth, channel, test receipt, event, HUD, audio, Donatty, restart and stop verified for this SHA today' {
 $proof=Get-Content -Raw "$Lab/private/live.json"|ConvertFrom-Json
 $proof.sha -eq (git rev-parse HEAD) -and $proof.version -eq $state.config.v -and $proof.date -eq (Get-Date -Format yyyyMMdd) -and $proof.passed -eq 'L01-L05' -and $proof.donatty -eq 'verified' -and $proof.deployment -eq $state.deployment
}
if($issues.Count){Write-Output "NOT READY ($($issues.Count))";exit 1}
Write-Output 'READY TO STREAM';exit 0
