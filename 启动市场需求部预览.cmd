@echo off
setlocal
cd /d "%~dp0"
set "PORT=43283"
node --disable-warning=ExperimentalWarning scripts\preview-market.mjs --launch
if errorlevel 1 (
    pause
    exit /b 1
)
start "" "http://127.0.0.1:43283/#/insight"
