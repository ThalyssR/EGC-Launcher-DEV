@echo off
cd /d "%~dp0"
if exist "python\python.exe" (
  "python\python.exe" -c "import game; game.prepare_engine(lambda msg,progress: print(msg))"
  if errorlevel 1 goto erro
  echo Motor preparado. Abra EGC Launcher.exe.
  pause
  exit /b 0
)
if not exist ".venv\Scripts\python.exe" python -m venv .venv
if errorlevel 1 goto erro
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto erro
echo Pronto. Feche a janela anterior do launcher e abra Iniciar.cmd.
pause
exit /b 0
:erro
echo Falha ao preparar o Minecraft. Verifique o Python e a conexao com a internet.
pause
exit /b 1

