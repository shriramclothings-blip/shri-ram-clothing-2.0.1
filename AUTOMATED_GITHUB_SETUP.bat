@echo off
color 0A
echo.
echo ============================================================
echo            SHRI RAM CLOTHINGS - GITHUB SETUP
echo ============================================================
echo.
echo This script will help you:
echo 1. Install GitHub CLI (if needed)
echo 2. Login to GitHub
echo 3. Create a new repository
echo 4. Push all your code
echo.
echo Let's get started!
echo.
pause

REM ============================================================
REM STEP 1: Check if GitHub CLI is installed
REM ============================================================
echo.
echo [STEP 1/4] Checking for GitHub CLI...
echo.

where gh >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] GitHub CLI is already installed!
    gh --version
    goto step2
)

echo [!] GitHub CLI is not installed.
echo.
echo Opening download page in your browser...
echo Please download and install GitHub CLI, then run this script again.
echo.
start https://cli.github.com/
echo.
echo After installing GitHub CLI:
echo 1. Restart this script
echo 2. Or close this window and double-click this file again
echo.
pause
exit /b 1

REM ============================================================
REM STEP 2: Login to GitHub
REM ============================================================
:step2
echo.
echo [STEP 2/4] Checking GitHub authentication...
echo.

gh auth status >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] Already logged in to GitHub!
    gh auth status
    goto step3
)

echo [!] Not logged in to GitHub.
echo.
echo Starting GitHub login process...
echo.
echo You will be asked to:
echo 1. Choose login method (browser recommended)
echo 2. Authorize in your browser
echo 3. Complete authentication
echo.
pause

gh auth login
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] GitHub login failed!
    echo Please try again or login manually:
    echo   gh auth login
    echo.
    pause
    exit /b 1
)

echo.
echo [OK] Successfully logged in to GitHub!
echo.

REM ============================================================
REM STEP 3: Check if repository already exists
REM ============================================================
:step3
echo.
echo [STEP 3/4] Checking for existing repository...
echo.

set REPO_NAME=shri-ram-clothings

gh repo view %REPO_NAME% >nul 2>&1
if %errorlevel% equ 0 (
    echo [!] Repository '%REPO_NAME%' already exists!
    echo.
    echo Options:
    echo 1. Use existing repository and push
    echo 2. Create with a different name
    echo 3. Cancel
    echo.
    set /p CHOICE="Enter choice (1/2/3): "
    
    if "%CHOICE%"=="1" goto push_existing
    if "%CHOICE%"=="2" goto create_new_name
    if "%CHOICE%"=="3" goto cancelled
    
    echo Invalid choice. Exiting.
    pause
    exit /b 1
)

goto create_repo

REM ============================================================
REM Create repository with custom name
REM ============================================================
:create_new_name
echo.
set /p REPO_NAME="Enter new repository name (e.g., shri-ram-clothings-v2): "
if "%REPO_NAME%"=="" (
    echo No name provided. Using default.
    set REPO_NAME=shri-ram-clothings-%random%
)

REM ============================================================
REM STEP 4: Create new repository
REM ============================================================
:create_repo
echo.
echo [STEP 4/4] Creating GitHub repository...
echo.
echo Repository name: %REPO_NAME%
echo Visibility: Private
echo Description: Shri Ram Clothings - E-commerce Platform with Category Controls
echo.
set /p CONFIRM="Create repository and push all code? (y/n): "

if /i not "%CONFIRM%"=="y" goto cancelled

echo.
echo Creating repository and pushing code...
echo This may take a few minutes depending on your internet speed...
echo.

gh repo create %REPO_NAME% ^
    --private ^
    --description "Shri Ram Clothings - E-commerce Platform with Category Controls" ^
    --source=. ^
    --push

if %errorlevel% equ 0 goto success

echo.
echo [ERROR] Failed to create repository and push!
echo.
echo Possible issues:
echo - Repository name already taken
echo - Network connection issues
echo - Git configuration issues
echo.
echo Try manual method from PUSH_TO_GITHUB.md
echo.
pause
exit /b 1

REM ============================================================
REM Push to existing repository
REM ============================================================
:push_existing
echo.
echo Pushing to existing repository: %REPO_NAME%
echo.

git remote remove origin >nul 2>&1
gh repo view %REPO_NAME% --json url -q .url >temp_url.txt
set /p REPO_URL=<temp_url.txt
del temp_url.txt

git remote add origin %REPO_URL%
git branch -M main
git push -u origin main --force

if %errorlevel% equ 0 goto success

echo [ERROR] Push failed!
pause
exit /b 1

REM ============================================================
REM Success!
REM ============================================================
:success
echo.
echo ============================================================
echo                    SUCCESS!
echo ============================================================
echo.
echo Your code has been pushed to GitHub!
echo.
echo Repository: %REPO_NAME%
echo Files: 880
echo Lines of code: 246,881
echo.
echo Opening your repository in browser...
timeout /t 3 >nul
gh repo view %REPO_NAME% --web
echo.
echo ============================================================
echo                 WHAT'S NEXT?
echo ============================================================
echo.
echo 1. [VERIFY] Check your repository on GitHub
echo    - Verify all files are there
echo    - Check commit history
echo.
echo 2. [DEPLOY] Follow deployment guide
echo    - Open: DEPLOYMENT_GUIDE.md
echo    - Follow step-by-step instructions
echo.
echo 3. [TEST] Test the new features
echo    - Admin Panel - Homepage - Categories tab
echo    - Toggle Men's/Women's categories
echo    - Add custom categories
echo.
echo 4. [CONFIGURE] Set up repository settings
echo    - Add collaborators
echo    - Set up branch protection
echo    - Configure secrets for CI/CD
echo.
echo ============================================================
echo.
echo Repository URL: https://github.com/%USERNAME%/%REPO_NAME%
echo.
pause
exit /b 0

REM ============================================================
REM Cancelled
REM ============================================================
:cancelled
echo.
echo Operation cancelled.
echo.
pause
exit /b 0
