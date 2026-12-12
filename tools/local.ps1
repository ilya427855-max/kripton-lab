$ErrorActionPreference='Stop'
$Root=Split-Path $PSScriptRoot -Parent
Set-Location $Root
$Lab=Join-Path $env:LOCALAPPDATA KriptonLab
$Bot=if($env:KR36_BOT_PATH){$env:KR36_BOT_PATH}else{Join-Path $env:USERPROFILE 'Desktop/Бот стример/Streamer.bot.exe'}
$Obs=if($env:KR36_OBS_PATH){$env:KR36_OBS_PATH}else{'D:/Steam/steamapps/common/OBS Studio/bin/64bit/obs64.exe'}
$Worker='https://kripton-lab-admin.ilya427855.workers.dev'
$env:WRANGLER_SEND_METRICS='false'
function New-LabDirectory([string]$Path){
 if(!(Test-Path -LiteralPath $Path)){
 New-Item -ItemType Directory -Path $Path -Force | Out-Null
 & icacls $Path /inheritance:r /grant:r "$([Security.Principal.WindowsIdentity]::GetCurrent().Name):(OI)(CI)F" | Out-Null
 if($LASTEXITCODE){throw 'Backup ACL failed'}
 }
}
function Get-LabKey {
 if($env:KR36_OVERLAY_TOKEN){return $env:KR36_OVERLAY_TOKEN}
 if(Test-Path "$Lab/private/relay.xml"){
 $secret=Import-Clixml "$Lab/private/relay.xml"
 return [Net.NetworkCredential]::new('local',$secret).Password
 }
}
function Invoke-LabStep([scriptblock]$Command){
 & $Command
 if ($LASTEXITCODE -ne 0){throw 'Release check failed'}
}
function Get-LabStatus {
 $key=Get-LabKey
 if(!$key){throw 'KR36_OVERLAY_TOKEN missing'}
 $body=@{time=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds();nonce=[guid]::NewGuid().ToString('N')}|ConvertTo-Json
 Invoke-RestMethod -Method Post -Uri "$Worker/ready" -Headers @{Authorization="Bearer $key"} -Body $body -ContentType application/json -TimeoutSec 10 -MaximumRedirection 0
}
function Show-LabPrograms {
 foreach($path in @($Bot,$Obs)){
 if(Test-Path -LiteralPath $path){$f=Get-Item -LiteralPath $path; Write-Output "$($f.Name) $($f.VersionInfo.ProductVersion)"}else{Write-Warning "Missing $path"}
 }
}
