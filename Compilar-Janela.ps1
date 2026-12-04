$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (!(Test-Path $csc)) { throw 'Compilador .NET Framework 4.x nao encontrado.' }
$native = Join-Path $PSScriptRoot 'native'
$out = Join-Path $native 'EGC Launcher.new.exe'
$exe = Join-Path $native 'EGC Launcher.exe'
& $csc /nologo /target:winexe /platform:x64 /optimize+ "/out:$out" /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll "/r:$native\Microsoft.Web.WebView2.Core.dll" "/r:$native\Microsoft.Web.WebView2.WinForms.dll" "$native\EGCNative.cs"
if ($LASTEXITCODE -ne 0 -or !(Test-Path $out)) { throw 'Compilacao falhou. O executavel anterior foi preservado.' }
if (!(Test-Path "$exe.original")) { Copy-Item -LiteralPath $exe -Destination "$exe.original" }
Move-Item -LiteralPath $out -Destination $exe -Force
Write-Host 'Janela compilada. Abra o EGC Launcher e teste clique direito, tamanho, bandeja e microfone.'
