@echo off
echo ========================================
echo   Push to GitHub - Shri Ram Clothings
echo ========================================
echo.

REM Check if remote is already set
git remote -v | findstr "origin" >nul
if %errorlevel% equ 0 (
    echo Remote 'origin' already exists!
    echo Current remote:
    git remote -v
    echo.
    echo Pushing to existing remote...
    git branch -M main
    git push -u origin main
    goto end
)

echo No remote repository configured yet.
echo.
echo Please enter your GitHub repository URL:
echo Example: https://github.com/YOUR_USERNAME/shri-ram-clothings.git
echo.
set /p REPO_URL="Repository URL: "

if "%REPO_URL%"=="" (
    echo ERROR: No URL provided!
    pause
    exit /b 1
)

echo.
echo Adding remote: %REPO_URL%
git remote add origin %REPO_URL%

echo.
echo Pushing to GitHub...
git branch -M main
git push -u origin main

:end
echo.
if %errorlevel% equ 0 (
    echo ========================================
    echo   SUCCESS! Code pushed to GitHub!
    echo ========================================
    echo.
    echo Your repository is now on GitHub.
    echo View it at: %REPO_URL%
    echo.
    echo Next steps:
    echo 1. Verify files on GitHub
    echo 2. Follow DEPLOYMENT_GUIDE.md to deploy
    echo 3. Test the category controls!
) else (
    echo ========================================
    echo   ERROR: Push failed!
    echo ========================================
    echo.
    echo Common issues:
    echo - Invalid repository URL
    echo - No write access to repository
    echo - Authentication required
    echo.
    echo See PUSH_TO_GITHUB.md for troubleshooting.
)

echo.
pause
