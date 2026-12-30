@echo off
title MatrixHub v1.2 - Local Stability Matrix Controller
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [MatrixHub] Node.js is required to run MatrixHub.
  echo Please install Node.js LTS from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [MatrixHub] First-time setup: installing dependencies...
  call npm install
)

if not exist "web\dist\index.html" (
  echo [MatrixHub] Building web studio and local bridge...
  call npm run build
)

echo.
echo ======================================================
echo   Starting MatrixHub v1.2...
echo   PC Browser: http://127.0.0.1:3188
echo   Phone:      Scan the QR code below on same Wi-Fi
echo ======================================================
echo.

start "" http://127.0.0.1:3188
call npm run start
pause
