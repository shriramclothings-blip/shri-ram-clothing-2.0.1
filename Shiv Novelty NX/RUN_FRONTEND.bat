@echo off
title SHIV NOVELTY NX - Frontend Storefront
echo ===================================================
echo   SHIV NOVELTY NX - Independent Storefront
echo   Centralized Multi-Tenant Backend Connected
echo   Technology Partner: Dinesh Global Enterprises Pvt. Ltd.
echo ===================================================
cd /d "%~dp0"
if not exist "node_modules" (
  echo Installing dependencies...
  call npm install --legacy-peer-deps
)
echo Starting dev server on http://localhost:5174 ...
call npm run dev
pause
