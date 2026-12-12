. "$PSScriptRoot/local.ps1"
$env:KR36_OVERLAY_TOKEN=Get-LabKey
if(!$env:KR36_OVERLAY_TOKEN){Write-Warning 'Missing KR36_OVERLAY_TOKEN. Run setup with -StoreRelayKey.'}
else{
 try{$state=Invoke-RestMethod 'http://127.0.0.1:17336/status' -TimeoutSec 2}catch{$state=$null}
 if(!$state){Start-Process -FilePath (Get-Command node).Source -WorkingDirectory $Root -ArgumentList 'stream/relay.js' -WindowStyle Hidden}
}
Remove-Item Env:KR36_OVERLAY_TOKEN -ErrorAction SilentlyContinue
foreach($app in @($Bot,$Obs)){
 if((Test-Path -LiteralPath $app) -and !(Get-Process ([IO.Path]::GetFileNameWithoutExtension($app)) -ErrorAction SilentlyContinue)){
 Start-Process -FilePath $app -WorkingDirectory (Split-Path $app -Parent) -WindowStyle Hidden
 }
}
Start-Sleep 12
& "$Root/CHECK_STREAM_READY.ps1"
