
@echo off
title ETD - One Click Launcher
color 0B

set "ROOT=%~dp0"
set "PYTHON=%ROOT%.venv\Scripts\python.exe"

echo.
echo ========================================
echo          ETD PERSONAL AI SYSTEM
echo ========================================
echo.

if not exist "%PYTHON%" (
    echo ERROR: Python virtual environment not found!
    pause
    exit /b 1
)

REM ========================================
REM 1. CHECK OLLAMA
REM ========================================

echo [1/3] Checking Ollama...

curl -fsS http://127.0.0.1:11434/api/tags >nul 2>&1

if errorlevel 1 (
    echo Ollama is offline. Starting server...
    start "Ollama Server" /min cmd /k ollama serve
) else (
    echo Ollama is already running.
)

set "READY=0"

for /l %%i in (1,1,30) do (
    curl -fsS http://127.0.0.1:11434/api/tags >nul 2>&1
    if not errorlevel 1 (
        set "READY=1"
        goto OLLAMA_READY
    )
    timeout /t 1 /nobreak >nul
)

:OLLAMA_READY

if "%READY%"=="0" (
    echo ERROR: Ollama failed to start.
    pause
    exit /b 1
)

echo Ollama connected!
echo.

REM ========================================
REM 2. START FASTAPI BACKEND
REM ========================================

echo [2/3] Checking ETD Backend...

curl -fsS http://127.0.0.1:8000/api/status >nul 2>&1

if errorlevel 1 (
    echo Starting FastAPI...
    start "ETD Backend" /D "%ROOT%backend" "%PYTHON%" -m uvicorn main:app --host 127.0.0.1 --port 8000
) else (
    echo Backend is already running.
)

set "READY=0"

for /l %%i in (1,1,30) do (
    curl -fsS http://127.0.0.1:8000/api/status >nul 2>&1
    if not errorlevel 1 (
        set "READY=1"
        goto BACKEND_READY
    )
    timeout /t 1 /nobreak >nul
)

:BACKEND_READY

if "%READY%"=="0" (
    echo ERROR: Backend failed to start.
    pause
    exit /b 1
)

echo Backend connected!
echo.

REM ========================================
REM 3. START FRONTEND
REM ========================================

echo [3/3] Starting ETD Frontend...

curl -fsS http://127.0.0.1:5500/ >nul 2>&1

if errorlevel 1 (
    start "ETD Frontend" /D "%ROOT%frontend" "%PYTHON%" -m http.server 5500 --bind 127.0.0.1
)

timeout /t 2 /nobreak >nul

start "" "http://127.0.0.1:5500/frontend/"
echo.
echo ========================================
echo          ETD IS READY!
echo ========================================
echo.
echo Ollama  : ONLINE
echo Backend : ONLINE
echo Frontend: ONLINE
echo.
echo You can now use ETD.
echo Keep the server windows open.
echo.
pause
