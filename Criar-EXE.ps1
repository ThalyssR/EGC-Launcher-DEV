param([string]$RuntimeFolder = '')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.IO.Compression.FileSystem
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (!(Test-Path $csc)) { throw 'Compilador .NET Framework 4.x nao encontrado.' }
if (!$RuntimeFolder) {
  if (Test-Path (Join-Path $PSScriptRoot 'python\pythonw.exe')) { $RuntimeFolder=$PSScriptRoot }
  else {
    $pick=New-Object System.Windows.Forms.FolderBrowserDialog
    $pick.Description='Selecione a pasta da versao anterior que possui a pasta python'
    if ($pick.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { throw 'Selecao cancelada.' }
    $RuntimeFolder=$pick.SelectedPath
  }
}
$runtime=Join-Path $RuntimeFolder 'python'
if (!(Test-Path (Join-Path $runtime 'pythonw.exe'))) { throw 'A pasta selecionada deve conter python\pythonw.exe. Extraia a versao completa primeiro.' }
$work=Join-Path ([IO.Path]::GetTempPath()) ('egc-build-'+[Guid]::NewGuid().ToString('N'))
$stage=Join-Path $work 'app'
New-Item -ItemType Directory -Path $stage | Out-Null
try {
  $versionLine = Select-String -Path (Join-Path $PSScriptRoot 'common.py') -Pattern '^VERSION\s*=\s*"(\d+\.\d+\.\d+)"'
  if (!$versionLine) { throw 'VERSION invalida em common.py' }
  $version = $versionLine.Matches[0].Groups[1].Value
  $metadata = Join-Path $work 'EGCAssemblyInfo.cs'
  @"
using System.Reflection;
[assembly: AssemblyTitle("EGC Launcher DEV")]
[assembly: AssemblyProduct("EGC Launcher DEV")]
[assembly: AssemblyCompany("ElGatoCarioca")]
[assembly: AssemblyDescription("Independent Minecraft Java Edition community launcher")]
[assembly: AssemblyVersion("${version}.0")]
[assembly: AssemblyFileVersion("${version}.0")]
[assembly: AssemblyInformationalVersion("$version")]
"@ | Set-Content -LiteralPath $metadata -Encoding UTF8
  $names=@('common.py','desktop.py','editorial.py','game.py','httpdiag.py','hub.py','instancezip.py','launcher.pyw','lifecycle.py','presence.py','memory.py','multi.py','overlay.py','updates.py','voicebridge.py','catalog.json','community.json','tray.ps1','requirements.txt','LICENSE','web','native')
  foreach($name in $names){Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $stage -Recurse -Force}
  Copy-Item -LiteralPath $runtime -Destination (Join-Path $stage 'python') -Recurse -Force
  # No accounts, launcher settings, modpacks or AppData are packaged.
  $native=Join-Path $stage 'native'; $nexe=Join-Path $native 'EGC Launcher.exe'
  & $csc /nologo /target:winexe /platform:x64 "/win32manifest:$PSScriptRoot\asInvoker.manifest" /optimize+ "/win32icon:$PSScriptRoot\web\app.ico" "/out:$nexe" /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll "/r:$native\Microsoft.Web.WebView2.Core.dll" "/r:$native\Microsoft.Web.WebView2.WinForms.dll" "$native\EGCNative.cs" $metadata
  if ($LASTEXITCODE -ne 0 -or !(Test-Path $nexe)) { throw 'Falha ao compilar a janela nativa.' }
  Remove-Item -LiteralPath (Join-Path $native 'EGCNative.cs')
  # Nao incluir copias de backup da janela nativa no pacote.
  foreach ($extra in @('EGC Launcher.exe.original','EGC Launcher.new.exe')) {
    $old = Join-Path $native $extra
    if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Force }
  }
  $payload=Join-Path $work 'payload.zip'
  [IO.Compression.ZipFile]::CreateFromDirectory($stage,$payload,[IO.Compression.CompressionLevel]::Optimal,$false)
  $out=Join-Path ([Environment]::GetFolderPath('Desktop')) "EGC Launcher $version DEV.exe"
  if (Test-Path $out) { throw "Ja existe $out. Renomeie o arquivo anterior antes de compilar novamente." }
  $update=Join-Path ([Environment]::GetFolderPath('Desktop')) 'EGC-Launcher-DEV.zip'
  $exe=Join-Path $work 'launcher.exe'
  $ico=Join-Path $PSScriptRoot 'web\app.ico'
  & $csc /nologo /target:winexe /platform:x64 "/win32manifest:$PSScriptRoot\asInvoker.manifest" /optimize+ "/out:$exe" "/win32icon:$ico" "/resource:$payload,EGCPayload" /r:System.dll /r:System.Core.dll /r:System.Windows.Forms.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll (Join-Path $PSScriptRoot 'EGCBootstrap.cs') $metadata
  if ($LASTEXITCODE -ne 0 -or !(Test-Path $exe)) { throw 'Falha ao compilar executavel unico.' }
  Move-Item -LiteralPath $exe -Destination $out
  Copy-Item -LiteralPath $payload -Destination $update -Force
  Write-Host "ZIP de atualizacao (publique como asset): $update"
  Write-Host "Executavel criado na area de trabalho: $out"
  Write-Host 'Teste no Windows antes de distribuir. Os componentes serao extraidos para LocalAppData.'
} finally { if(Test-Path $work){Remove-Item -LiteralPath $work -Recurse -Force} }
