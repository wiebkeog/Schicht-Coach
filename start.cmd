@echo off
rem Startet den Schicht-Coach. Doppelklick genuegt.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte zuerst Node.js installieren: https://nodejs.org
  pause
  exit /b 1
)
echo Schicht-Coach startet. Der Browser oeffnet sich gleich.
echo Zum Beenden dieses Fenster schliessen.
echo.
start "" /min cmd /c "timeout /t 2 /nobreak >nul & explorer http://localhost:3000"
call npm.cmd start
pause
