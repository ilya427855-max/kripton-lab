[CmdletBinding(SupportsShouldProcess=$true)]
param([string]$ApprovedSha,[switch]$Production)
. "$PSScriptRoot/local.ps1"
$sha=git rev-parse HEAD
if(!$Production -or !$PSCmdlet.ShouldProcess("kripton-lab-admin / $sha",'Migrate D1 and deploy Worker')){
 Invoke-LabStep {node test/d1.js}
 Invoke-LabStep {npm.cmd run build}
 return
}
if($ApprovedSha -cne $sha -or $sha -notmatch '^[a-f0-9]{40}$'){throw 'Separate release approval must match HEAD'}
if(git status --porcelain){throw 'Clean worktree required'}
if((git remote get-url origin) -notmatch '^https://github\.com/ilya427855-max/kripton-lab(\.git)?$'){throw 'Unexpected repository'}
if((Get-Process obs64,Streamer.bot -ErrorAction SilentlyContinue)){throw 'Stop legacy writers first'}
Invoke-LabStep {node tools/verify.js}
Invoke-LabStep {npm.cmd audit --audit-level=high}
Invoke-LabStep {npm.cmd test}
Invoke-LabStep {node test/d1.js}
Invoke-LabStep {npm.cmd run build}
$dest="$Lab/Backups/deploy-$(Get-Date -Format yyyyMMdd-HHmmss)"
New-LabDirectory $dest
$cli='.\node_modules\.bin\wrangler.cmd'
Invoke-LabStep {& $cli d1 export kripton-lab-admin --remote --config admin/wrangler.toml --output "$dest/d1.sql"}
Invoke-LabStep {node tools/rehearse.js "$dest/d1.sql"}
Invoke-LabStep {node tools/migration.js "$dest/expand.sql"}
Invoke-LabStep {& $cli d1 execute kripton-lab-admin --config admin/wrangler.toml --remote --file "$dest/expand.sql" --yes}
Invoke-LabStep {& $cli deploy --config admin/wrangler.toml --keep-vars}
if((Invoke-RestMethod "$Worker/health").release -ne '7.0.0'){throw 'Worker smoke failed'}
$check=Get-LabStatus
if($check.drift -or $check.schema -ne 7){throw 'D1 check failed'}
Write-Output 'Worker deployed. Verify the owner-approved Pages switch and perform live smoke before stream.'
