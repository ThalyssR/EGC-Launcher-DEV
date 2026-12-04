@echo off
cd /d "%~dp0"
if exist "EGC Launcher.exe" (
  start "" "EGC Launcher.exe"
  exit /b
)
if exist ".venv\Scripts\pythonw.exe" (
  start "" ".venv\Scripts\pythonw.exe" launcher.pyw
  exit /b
)
where pythonw.exe >nul 2>&1
if errorlevel 1 (
  echo Instale Python 3.11 ou superior de python.org com a opcao Add Python to PATH.
  pause
  exit /b 1
)
start "" pythonw.exe launcher.pyw

