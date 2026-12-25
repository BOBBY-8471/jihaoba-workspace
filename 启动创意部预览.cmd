@echo off
setlocal
cd /d "%~dp0"
set "PORT=5220"
node --disable-warning=ExperimentalWarning scripts\preview-creative.mjs --launch
if errorlevel 1 (
    pause
    exit /b 1
)
start "" "http://127.0.0.1:5220/#/idea"
