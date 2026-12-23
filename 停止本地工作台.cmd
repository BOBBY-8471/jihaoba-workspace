@echo off
setlocal
cd /d "%~dp0"
node.exe tools\start.mjs --stop
if errorlevel 1 (
  echo Check the service window and try again.
  pause
  exit /b 1
)
exit /b 0
