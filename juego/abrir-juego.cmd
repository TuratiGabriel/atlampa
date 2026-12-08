@echo off
rem Abre el juego en su propia ventana (fuera de Claude): ventana de app de Chrome, sin barra del navegador, 16:9.
rem Levanta el servidor local en el puerto 8190 (si ya corre, sólo abre la ventana). F = pantalla completa, Esc la quita.
cd /d "%~dp0.."
powershell -NoProfile -Command "if (-not (Test-NetConnection 127.0.0.1 -Port 8190 -InformationLevel Quiet -WarningAction SilentlyContinue)) { Start-Process python -ArgumentList 'herramientas\servidor.py','8190' -WindowStyle Minimized; Start-Sleep -Seconds 2 }"
set "URL=http://localhost:8190/juego/"
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=%URL% --window-size=1600,900
) else (
  start "" msedge --app=%URL% --window-size=1600,900
)
