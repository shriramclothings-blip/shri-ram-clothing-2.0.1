@echo off
cls
echo.
echo ════════════════════════════════════════════════════════════
echo    SHRI RAM CLOTHINGS EMAIL PORTAL - Starting...
echo ════════════════════════════════════════════════════════════
echo.
echo [Step 1/2] Checking local backend status...
echo.
curl -s http://localhost:5000/api/health
echo.
echo.
echo [Step 2/2] Starting email portal frontend...
echo.
echo ════════════════════════════════════════════════════════════
echo    EMAIL PORTAL
echo ════════════════════════════════════════════════════════════
echo.
echo    URL: http://localhost:5177
echo    Backend: http://localhost:5000
echo.
echo    LOGIN CREDENTIALS:
echo    Email: admin@norenfashion.in
echo    Password: Noren@Admin2024
echo.
echo    Press Ctrl+C to stop
echo ════════════════════════════════════════════════════════════
echo.

cd Others-POETAL\email-portal
call npm run dev
