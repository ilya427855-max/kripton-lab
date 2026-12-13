param([Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$files='extension/panel.html','extension/config.html','extension/panel.js','source/core.js','source/reactor.js','source/reactor.css'
$zip=[IO.Compression.ZipFile]::Open($Output,[IO.Compression.ZipArchiveMode]::Create)
try{
foreach($file in $files){
$path=(Resolve-Path -LiteralPath $file).Path
[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$path,[IO.Path]::GetFileName($path))|Out-Null
}
}finally{$zip.Dispose()}
(Get-FileHash -LiteralPath $Output).Hash