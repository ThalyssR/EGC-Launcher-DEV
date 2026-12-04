@echo off
cd /d "%~dp0"
if exist "python\pythonw.exe" (
  start "" "python\pythonw.exe" "encerrar.pyw"
) else (
  start "" pythonw.exe "encerrar.pyw"
)

