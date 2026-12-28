@echo off
title ADITI 5.0 - One-Click Standalone Single-File EXE Compiler
color 0F
cls
echo ============================================================================
echo          ADITI 5.0 - ONE-CLICK STANDALONE SINGLE-FILE EXE COMPILER
echo   Produces:
echo     1) release\ADITI-5.0-Portable.exe  (1 file: copy anywhere ^& run!)
echo     2) release\ADITI-5.0-Setup.exe     (1 file: one-click PC installer!)
echo   Includes: ALL 17 VRM Models + Brand Icons + Pre-Configured API Keys
echo             + Standalone Zero-Python Backend!
echo ============================================================================
echo.
cd /d "%~dp0"

set "PY_EXE=python"
where python >nul 2>&1
if errorlevel 1 (
  if exist "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
)

echo [0/5] Closing any running ADITI processes so old files aren't locked...
taskkill /F /IM aditi_backend.exe >nul 2>&1
taskkill /F /IM "ADITI 5.0.exe" >nul 2>&1
taskkill /F /IM "ADITI-5.0-Portable.exe" >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000 " ^| findstr "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
timeout /t 2 /nobreak >nul
echo.

echo [1/5] Exporting pre-configured API keys into bundled seed vault...
echo       (Never prints secrets; preserves ALL existing APIs on new devices!)
"%PY_EXE%" "scripts\export_vault_seed.py"
if errorlevel 1 (
  echo [WARN] Vault seed export reported an issue - continuing safely.
)
echo.

echo [2/5] Regenerating multi-resolution brand icons (.ico / .png)...
if exist "assets\aditi_logo_master.png" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\build_ico_from_master.ps1"
) else (
  echo       Using existing assets\icon.ico and assets\icon.png.
)
echo.

echo [3/5] Verifying Python ^& Node dependencies...
if not exist "node_modules\electron" (
  echo       Installing Electron ^& Three.js dependencies...
  call npm install
)
echo.

echo [4/5] Compiling standalone zero-Python backend (PyInstaller)...
"%PY_EXE%" -c "import PyInstaller" >nul 2>&1
if errorlevel 1 (
  echo       Installing PyInstaller for standalone portability...
  "%PY_EXE%" -m pip install --quiet pyinstaller
)
"%PY_EXE%" -c "import PyInstaller" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] PyInstaller failed to install! A standalone single-file EXE
  echo         requires PyInstaller to bundle the Python backend.
  pause
  exit /b 1
)

set "ENV_ARG="
if exist ".env" set "ENV_ARG=--add-data .env;."
if exist "dist\aditi_backend" rmdir /S /Q "dist\aditi_backend" >nul 2>&1
if exist "build\aditi_backend" rmdir /S /Q "build\aditi_backend" >nul 2>&1
echo       Compiling app.py + 17 VRM models -^> dist\aditi_backend\aditi_backend.exe ...
"%PY_EXE%" -m PyInstaller --noconfirm --clean --onedir --noconsole ^
  --name aditi_backend ^
  --add-data "virtual_life\data;virtual_life\data" ^
  --add-data "static;static" ^
  --add-data "assets;assets" ^
  --add-data "companion;companion" ^
  %ENV_ARG% ^
  --hidden-import uvicorn.logging ^
  --hidden-import uvicorn.loops.auto ^
  --hidden-import uvicorn.protocols.http.auto ^
  --hidden-import uvicorn.protocols.websockets.auto ^
  --hidden-import uvicorn.lifespan.on ^
  --hidden-import uvicorn.lifespan.off ^
  --hidden-import edge_tts ^
  --hidden-import groq ^
  --hidden-import multipart ^
  --hidden-import python_multipart ^
  --hidden-import virtual_life.routes ^
  --hidden-import virtual_life.intelligence_core ^
  --hidden-import virtual_life.performance_monitor ^
  app.py
if errorlevel 1 (
  echo [ERROR] PyInstaller backend build failed! Check messages above.
  pause
  exit /b 1
)
echo.

echo [5/5] Building SINGLE-FILE Windows EXEs via electron-builder...
echo       (Please wait 1-3 minutes while compressing into single standalone EXEs)
if exist "release\ADITI" del /F /Q "release\ADITI" >nul 2>&1
call npx --yes electron-builder --win portable nsis --x64
if errorlevel 1 (
  echo.
  echo [ERROR] electron-builder failed! Check messages above.
  pause
  exit /b 1
)

echo.
echo Updating Desktop ^& Project shortcuts...
"%PY_EXE%" "create_desktop_shortcut.py"

echo.
echo ============================================================================
echo   BUILD COMPLETE!
echo.
echo   TO COPY TO ANY OTHER WINDOWS PC, COPY ONLY *ONE* OF THESE SINGLE FILES:
echo     -^> release\ADITI-5.0-Portable.exe  (No install! Just double-click!)
echo     -^> release\ADITI-5.0-Setup.exe     (One-click installer, faster launch!)
echo.
echo   DO NOT copy the loose exe inside win-unpacked\ (it needs DLLs next to it).
echo   ALL 17 VRM models, male/female voices, new icon ^& pre-configured API keys
echo   are safely bundled inside! New PCs can add unlimited extra APIs anytime.
echo ============================================================================
echo.
pause
