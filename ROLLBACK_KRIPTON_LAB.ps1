[CmdletBinding(SupportsShouldProcess=$true)]
param([string]$Baseline='857d098aaa5597cc0037acad8a19212d1ef5ab8b')
. "$PSScriptRoot/tools/local.ps1"
if($Baseline -notmatch '^[a-f0-9]{40}$'){throw 'Expected full baseline SHA'}
Invoke-LabStep {git cat-file -e "$Baseline^{commit}"}
$dest="$Lab/rollback-$Baseline"
if($PSCmdlet.ShouldProcess($dest,'Prepare read-only rollback package without replacing D1 or working tree')){
 New-LabDirectory $dest
 if(!(Test-Path "$dest/baseline.zip")){Invoke-LabStep {git archive --format=zip --output="$dest/baseline.zip" $Baseline}}
 Get-FileHash "$dest/baseline.zip"
 Write-Output 'Review docs/OPERATIONS.md. Safe mode first. Do not enable V4 writers against a V7 ledger.'
}
