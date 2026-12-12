@echo off
title SR Run website - Shri Ram Clothings
color 0E
set "ROOT=%~dp0"

echo.
echo ============================================================
echo   SHRI RAM CLOTHINGS - Launching Backend ^& Main Website
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    pause
    exit /b 1
)

if not exist "%ROOT%backend\node_modules" (
    echo [Setup] Installing Backend dependencies...
    pushd "%ROOT%backend"
    call npm install
    popd
)

if not exist "%ROOT%frontend\node_modules" (
    echo [Setup] Installing Frontend dependencies...
    pushd "%ROOT%frontend"
    call npm install
    popd
)

echo [0/2] Checking ports 5000 and 5173...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 5000,5173 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }" >nul 2>&1

echo [1/2] Starting Backend server on http://localhost:5000 ...
start "SR Backend (5000)" /D "%ROOT%backend" cmd /k "npm start"

timeout /t 2 /nobreak >nul

echo [2/2] Starting Main Website on http://localhost:5173 ...
start "SR Main Website (5173)" /D "%ROOT%frontend" cmd /k "set VITE_API_URL=http://localhost:5000/api& set VITE_SITE_URL=http://localhost:5173& npm run dev -- --port 5173 --strictPort"

echo Waiting for http://localhost:5173 to be ready...
powershell -NoProfile -Command "$ready = $false; for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -Uri 'http://localhost:5173/' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $ready = $true; break } } catch {}; Start-Sleep -Seconds 1 }; if (-not $ready) { exit 1 }"
if errorlevel 1 (
    echo [WARNING] Frontend took too long to respond on http://localhost:5173.
    echo Please check the "SR Main Website (5173)" window for details.
    pause
    exit /b 1
)

echo.
echo ============================================================
echo   Shri Ram Clothings is running!
echo   - Main Website : http://localhost:5173
echo   - Backend API  : http://localhost:5000
echo ============================================================
echo.
echo Opening http://localhost:5173 in your browser...
start "" "http://localhost:5173"
echo.
echo Close the "SR Backend (5000)" and "SR Main Website (5173)" windows to stop the servers.
timeout /t 4 /nobreak >nul
