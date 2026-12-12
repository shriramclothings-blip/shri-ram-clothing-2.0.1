@echo off
echo ========================================
echo   Create GitHub Repo and Push
echo ========================================
echo.

REM Check if GitHub CLI is installed
where gh >nul 2>&1
if %errorlevel% neq 0 (
    echo GitHub CLI (gh) is not installed!
    echo.
    echo Please choose an option:
    echo 1. Install GitHub CLI from: https://cli.github.com/
    echo 2. OR use manual method (see PUSH_TO_GITHUB.md)
    echo.
    pause
    exit /b 1
)

echo Checking GitHub authentication...
gh auth status >nul 2>&1
if %errorlevel% neq 0 (
    echo You are not logged in to GitHub.
    echo.
    echo Starting GitHub login...
    gh auth login
    if %errorlevel% neq 0 (
        echo Login failed!
        pause
        exit /b 1
    )
)

echo.
echo ========================================
echo   Create New GitHub Repository
echo ========================================
echo.
echo Repository name: shri-ram-clothings
echo Description: E-commerce platform with category controls
echo Visibility: Private (recommended for production)
echo.
set /p CONFIRM="Create repository and push? (y/n): "

if /i not "%CONFIRM%"=="y" (
    echo Cancelled.
    pause
    exit /b 0
)

echo.
echo Creating repository on GitHub...
gh repo create shri-ram-clothings --private --description "Shri Ram Clothings - E-commerce Platform with Category Controls" --source=. --push

if %errorlevel% equ 0 (
    echo.
    echo ========================================
    echo   SUCCESS!
    echo ========================================
    echo.
    echo Repository created and code pushed!
    echo.
    echo View your repository:
    gh repo view --web
    echo.
    echo Next steps:
    echo 1. Verify files on GitHub
    echo 2. Follow DEPLOYMENT_GUIDE.md
    echo 3. Configure repository settings
    echo 4. Add collaborators if needed
    echo 5. Deploy and test!
) else (
    echo.
    echo ========================================
    echo   ERROR
    echo ========================================
    echo.
    echo Repository creation failed!
    echo.
    echo Possible reasons:
    echo - Repository already exists
    echo - Network issues
    echo - GitHub CLI not properly authenticated
    echo.
    echo Try manual method: See PUSH_TO_GITHUB.md
)

echo.
pause
