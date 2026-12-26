@echo off
setlocal
cd /d "%~dp0"
if not defined JHB_HARNESS_IDEA_PORT set "JHB_HARNESS_IDEA_PORT=5221"
node --disable-warning=ExperimentalWarning scripts\preview-creative.mjs --launch
if errorlevel 1 (
    pause
    exit /b 1
)
start "" "http://127.0.0.1:%JHB_HARNESS_IDEA_PORT%/#/idea"
