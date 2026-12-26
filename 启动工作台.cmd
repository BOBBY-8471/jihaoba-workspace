@echo off
setlocal
cd /d "%~dp0"
node scripts\launch.mjs
if errorlevel 1 (
    pause
    exit /b 1
)
if not defined JHB_HARNESS_PORT set "JHB_HARNESS_PORT=4183"
start "" "http://127.0.0.1:%JHB_HARNESS_PORT%/"
