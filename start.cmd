@echo off
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo [anirss] Node.js not found. Please install Node.js 24.
  pause
  exit /b 1
)
if "%ANIRSS_PORT%"=="" set ANIRSS_PORT=%QBRSS_PORT%
if "%ANIRSS_PORT%"=="" set ANIRSS_PORT=8777
node "%~dp0dev\start-source.js" %*
if errorlevel 1 pause
