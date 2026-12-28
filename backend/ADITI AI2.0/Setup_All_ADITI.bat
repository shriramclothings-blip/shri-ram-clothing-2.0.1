@echo off
title ADITI 5.3 - Full One-Click Setup
color 0A
cd /d "%~dp0"
echo =====================================================================
echo             ADITI 5.3 - COMPLETE ONE-CLICK SETUP
echo       Installs: Python deps + Electron deps
echo =====================================================================
echo.

echo [1/2] Installing ADITI Python backend requirements...
python -m pip install --upgrade pip
pip install -r requirements.txt

echo.
echo [2/2] Installing Electron / Three.js packages (if needed)...
if not exist "node_modules\electron" (
  call npm install
) else (
  echo node_modules already installed - skipping.
)

echo.
echo =====================================================================
echo   FULL SETUP COMPLETE!
echo   Double-click Launch_Aditi_AI.bat anytime to run everything!
echo =====================================================================
pause
