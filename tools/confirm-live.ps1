# Owner-operated after a supervised live rehearsal.
. "$PSScriptRoot/local.ps1"
$state=Get-LabStatus
if($state.queue -or ($state.pending | Where-Object status -eq uncertain) -or !$state.bot -or !$state.obs -or !$state.twitch.verified -or $state.drift -or $state.config.safe -or $state.config.mode -ne 'normal'){throw 'Live prerequisites missing'}
foreach($item in @(
 'L01 Twitch user and owner OAuth, real channel, normal owner message visible, automatic reply hidden, deletion, follow/sub/raid/gift, exactly one XP handler',
 'L02 One controlled D1 receipt, retry and zero drift',
 'L03 Deployed Pages on current release, login, logout and snow',
 'L04 Bot action list, reconnect, offline fallback and no duplicated answers',
 'L05 Cat, profile opt-in and opt-out, audible radio exactly once, red eyes, mute and stop, Donatty native test with moderated long text, TTS off and no duplicate audio, external Sound Alerts restored without errors'
)){
 if((Read-Host "$item [PASS]") -cne 'PASS'){throw 'Verification incomplete'}
}
New-LabDirectory "$Lab/private"
@{sha=(git rev-parse HEAD);version=$state.config.v;date=(Get-Date -Format yyyyMMdd);passed='L01-L05';donatty='verified';deployment=$state.deployment} | ConvertTo-Json | Set-Content "$Lab/private/live.json"
& "$Root/CHECK_STREAM_READY.ps1"
exit $LASTEXITCODE
