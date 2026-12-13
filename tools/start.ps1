. "$PSScriptRoot/local.ps1"
$env:KR36_OVERLAY_TOKEN=Get-LabKey
if(!$env:KR36_OVERLAY_TOKEN){Write-Warning 'Missing KR36_OVERLAY_TOKEN. Run setup with -StoreRelayKey.'}
else{
 try{$state=Invoke-RestMethod 'http://127.0.0.1:17336/status' -TimeoutSec 2}catch{$state=$null}
 if(!$state){
 New-LabDirectory "$Lab/private"
 $log="$Lab/private/relay-$(Get-Date -Format yyyyMMdd-HHmmss-fff)"
 Start-Process -FilePath (Get-Command node).Source -WorkingDirectory $Root -ArgumentList 'stream/relay.js' -WindowStyle Hidden -RedirectStandardOutput "$log.out.log" -RedirectStandardError "$log.err.log"
 }
}
Remove-Item Env:KR36_OVERLAY_TOKEN -ErrorAction SilentlyContinue
foreach($app in @($Bot,$Obs)){
 if((Test-Path -LiteralPath $app) -and !(Get-Process ([IO.Path]::GetFileNameWithoutExtension($app)) -ErrorAction SilentlyContinue)){
 Start-Process -FilePath $app -WorkingDirectory (Split-Path $app -Parent) -WindowStyle Hidden
 }
}

for($i=0;$i -lt 15;$i++){
 Start-Sleep 3
 try{
  $r=Invoke-RestMethod 'http://127.0.0.1:17336/status' -TimeoutSec 2
  if($r.chat -and $r.connected -and $r.online -and $r.rendered.rig -and $r.channels -contains 'chat'){break}
 }catch{}
}

& "$Root/CHECK_STREAM_READY.ps1"
exit $LASTEXITCODE
