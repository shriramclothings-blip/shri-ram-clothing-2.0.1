@echo off
title SHIV NOVELTY NX - Frontend Dev Server
color 0D

echo ========================================================
echo    SHIV NOVELTY NX - Independent Storefront Launcher
echo ========================================================
echo.

cd /d "%~dp0Shiv Novelty NX"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Please install Node.js 20+ from https://nodejs.org/
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [INFO] Installing dependencies for Shiv Novelty NX...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo.
echo [INFO] Starting Shiv Novelty NX at http://localhost:5174
echo [INFO] Connected to centralized multi-tenant API (see .env)
echo [INFO] Press Ctrl+C to stop the server.
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:5174"
call npm run dev

pause
