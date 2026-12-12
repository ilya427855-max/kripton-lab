$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$dir=Join-Path $env:LOCALAPPDATA 'KriptonLab/stream'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
$voice.SelectVoice('Microsoft Irina Desktop')
$voice.Rate=0
$phrases=@('Сектор тридцать шесть. На связи лаборатория.','Приём. Образец получен. Спасибо за помощь.','Мурчание в эфире. Связь восстановлена.')
for($i=0;$i -lt 3;$i++){
  $file=Join-Path $dir "radio$i.wav"
  if(Test-Path -LiteralPath $file){continue}
  $buffer=New-Object System.IO.MemoryStream
  $format=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
  $voice.SetOutputToAudioStream($buffer,$format)
  $voice.Speak($phrases[$i])
  $voice.SetOutputToNull()
  $pcm=[Convert]::ToBase64String($buffer.ToArray())
  $pcm | node "$PSScriptRoot/audio.js" $file
  if($LASTEXITCODE){throw 'Audio render failed'}
}
} finally {$voice.Dispose()}
