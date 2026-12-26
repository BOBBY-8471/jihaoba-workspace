@echo off
setlocal
cd /d "%~dp0"
if not defined JHB_HARNESS_MARKET_PORT set "JHB_HARNESS_MARKET_PORT=43284"
node --disable-warning=ExperimentalWarning scripts\preview-market.mjs --launch
if errorlevel 1 (
    pause
    exit /b 1
)
start "" "http://127.0.0.1:%JHB_HARNESS_MARKET_PORT%/#/insight"
