@echo off
rem Legt erfundene Demo-Daten an. ACHTUNG: loescht vorher alle Daten dieser Installation.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte zuerst Node.js installieren: https://nodejs.org
  pause
  exit /b 1
)
echo Achtung: Das loescht ALLE Daten dieser Installation und legt neue Demo-Daten an.
choice /m "Fortfahren"
if errorlevel 2 exit /b 0
call npm.cmd run demo:reset
echo.
pause
