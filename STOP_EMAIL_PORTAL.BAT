@echo off
title Shri Ram Clothings Email Portal - Stop Servers
color 0C

echo ============================================
echo    Shri Ram Clothings - Stop Node Servers
echo ============================================
echo.

echo [STOPPING] Killing Node.js processes (frontend only)...
echo.

REM Kill all Node.js processes
taskkill /F /IM node.exe /T 2>nul

if errorlevel 1 (
    echo [INFO] No Node.js processes were running.
) else (
    echo [SUCCESS] All Node.js processes stopped!
)

echo.
echo ============================================
echo        Frontend Stopped
echo ============================================
echo.
echo Email Portal (Port 5177): STOPPED
echo Local Backend (Port 5000): STOPPED
echo.
echo Restart anytime using RUN.BAT or START_EMAIL_PORTAL.BAT
echo.
pause