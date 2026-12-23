@echo off
setlocal
cd /d "%~dp0"
set "DEV_URL=http://127.0.0.1:5190/dev"
where.exe node.exe >nul 2>&1
if errorlevel 1 goto missing
node.exe -e "fetch(process.env.DEV_URL,{signal:AbortSignal.timeout(1800)}).then(async r=>process.exit(r.ok&&(await r.text()).includes('jhb.appearance')?0:2)).catch(()=>process.exit(1))"
if errorlevel 2 goto occupied
if not errorlevel 1 goto open
if not exist "node_modules\vite\bin\vite.js" goto missing
call npm.cmd run review:build
if errorlevel 1 goto failed
node.exe node_modules\vite\bin\vite.js preview --outDir portable/review --host 127.0.0.1 --port 5190 --strictPort --open /dev
if errorlevel 1 goto failed
exit /b 0
:open
start "" "%DEV_URL%"
exit /b 0
:occupied
echo Port 5190 is already in use by another application.
goto failed
:missing
echo Install Node.js 24 and run npm ci in this project first.
:failed
pause
exit /b 1
