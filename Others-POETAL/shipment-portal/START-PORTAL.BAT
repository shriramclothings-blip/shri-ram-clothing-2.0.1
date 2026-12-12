@echo off
REM ═══════════════════════════════════════════════════════════════════════════════
REM NOREN Shipment Portal - Quick Start (Auto-opens browser)
REM ═══════════════════════════════════════════════════════════════════════════════

title Shri Ram Clothings Shipment Portal

cls
echo.
echo     ███╗   ██╗ ██████╗ ██████╗ ███████╗███╗   ██╗
echo     ████╗  ██║██╔═══██╗██╔══██╗██╔════╝████╗  ██║
echo     ██╔██╗ ██║██║   ██║██████╔╝█████╗  ██╔██╗ ██║
echo     ██║╚██╗██║██║   ██║██╔══██╗██╔══╝  ██║╚██╗██║
echo     ██║ ╚████║╚██████╔╝██║  ██║███████╗██║ ╚████║
echo     ╚═╝  ╚═══╝ ╚═════╝ ╚═╝  ╚═╝╚══════╝╚═╝  ╚═══╝
echo.
echo     SHIPMENT ^& LOGISTICS MANAGEMENT PORTAL
echo     ═══════════════════════════════════════════════════════
echo.

REM Check Node.js
where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo ❌ Node.js not found! Install from https://nodejs.org
    pause
    exit /b 1
)

echo ✅ System Check: Node.js %node -v%
echo.

REM Install dependencies if needed
if not exist "node_modules\" (
    echo 📦 First run - Installing dependencies...
    echo Please wait, this may take 2-3 minutes...
    echo.
    call npm install
    echo.
    echo ✅ Installation complete!
    echo.
)

REM Create .env if missing
if not exist ".env" (
    copy .env.example .env >nul
    echo ✅ Configuration file created
    echo.
)

echo ══════════════════════════════════════════════════════════════
echo 🚀 LAUNCHING SHIPMENT PORTAL...
echo ══════════════════════════════════════════════════════════════
echo.
echo 🌐 Backend API:  http://localhost:5000
echo 🌐 Portal URL:   http://localhost:5174
echo.
echo ⏱️  Starting server... (opens in browser when ready)
echo.
echo 💡 Press Ctrl+C to stop the server
echo ══════════════════════════════════════════════════════════════
echo.

REM Start dev server and auto-open browser after 3 seconds
start /B npm run dev
timeout /t 5 /nobreak >nul
start http://localhost:5174

REM Keep window open
echo.
echo ✅ Portal is running!
echo.
echo 📋 Available Features:
echo    • Dashboard ^& Analytics
echo    • Order Management
echo    • Shipment Tracking
echo    • Courier Management
echo    • Warehouse Operations
echo    • Returns ^& RTO
echo    • Reports ^& Exports
echo.
pause
