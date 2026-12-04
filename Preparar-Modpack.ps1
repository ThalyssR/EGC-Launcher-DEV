$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
$python=Get-ChildItem -Path "$env:LOCALAPPDATA\EGCLauncher-Binaries" -Filter python.exe -Recurse -ErrorAction SilentlyContinue | Where-Object {$_.Directory.Name -eq 'python'} | Select-Object -First 1
if(!$python){
  $pick=New-Object System.Windows.Forms.FolderBrowserDialog
  $pick.Description='Selecione a pasta do launcher antigo que possui a pasta python'
  if($pick.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK){exit 1}
  $path=Join-Path $pick.SelectedPath 'python\python.exe'
}else{$path=$python.FullName}
if(!(Test-Path -LiteralPath $path)){throw 'Python nao encontrado.'}
& $path (Join-Path $PSScriptRoot 'exportar-instancia.py')
if($LASTEXITCODE -ne 0){throw 'Exportacao nao concluida.'}
