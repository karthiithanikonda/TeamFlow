@echo off
cd /d "%~dp0"
title TeamFlow
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist node_modules\.package-lock.json (
  echo Installing packages. This takes a few minutes the first time.
  call npm install
  if errorlevel 1 goto failed
)
if not exist backend\.env (
  call npm run setup
  if errorlevel 1 goto failed
)
echo Starting TeamFlow at http://localhost:5173
echo Keep this window open. Press Ctrl+C to stop.
start "" /b cmd /c "timeout /t 8 /nobreak >nul & start http://localhost:5173"
call npm run dev
pause
exit /b 0
:failed
echo.
echo Something went wrong. Read the message above, fix it and start this file again.
pause
exit /b 1
