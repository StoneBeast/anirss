@echo off
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo [anirss] Node.js not found. Please install Node.js 24.
  exit /b 1
)
if "%ANIRSS_PORT%"=="" set ANIRSS_PORT=%QBRSS_PORT%
if "%ANIRSS_PORT%"=="" set ANIRSS_PORT=8777
set "ERRORLEVEL="
node "%~dp0dev\start-source.js" %*
exit /b %errorlevel%
