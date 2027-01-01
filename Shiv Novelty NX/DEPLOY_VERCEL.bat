@echo off
title Deploy Shiv Novelty NX to Vercel
echo ============================================
echo   SHIV NOVELTY NX - VERCEL PRODUCTION DEPLOY
echo ============================================
echo.
cd /d "%~dp0"

echo [1/2] Running production build check...
call npm run build:production
if errorlevel 1 (
  echo.
  echo ERROR: Production build failed. Fix errors above before deploying.
  pause
  exit /b 1
)

echo.
echo [2/2] Deploying Shiv Novelty NX directly to Vercel...
echo       (If prompted to log in, complete login in your browser.)
echo       (When asked "Link to existing project?", choose Y for existing or N for new.)
echo.
call vercel --prod
if errorlevel 1 (
  echo.
  echo ERROR: Vercel deployment failed.
  pause
  exit /b 1
)

echo.
echo ============================================
echo   DEPLOYMENT COMPLETE!
echo ============================================
pause
