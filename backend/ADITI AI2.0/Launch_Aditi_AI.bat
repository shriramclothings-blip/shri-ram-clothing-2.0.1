@echo off
title ADITI 5.3 - Virtual Life, Human Mind and ElevenLabs Voice
color 0B
cls
echo =====================================================================
echo        ADITI 5.3 - VIRTUAL LIFE, HUMAN MIND ^& ELEVENLABS
echo     Multi-Agent AI  ^|  3D Companions  ^|  Gemini ^& Groq  ^|  HD Voice
echo =====================================================================
echo.
cd /d "%~dp0"

echo [1/3] Cleaning up any old server still on port 8000...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000 " ^| findstr "LISTENING"') do taskkill /F /PID %%a >nul 2>&1

echo [2/3] Checking Python backend dependencies...
python -c "import fastapi, uvicorn, groq, multipart, edge_tts" >nul 2>&1
if errorlevel 1 (
  echo       Installing missing Python requirements...
  pip install -r requirements.txt
)

echo [3/3] Launching ADITI 5.3 Desktop App...
start "" cmd /c "npx electron ."
