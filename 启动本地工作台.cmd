@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>&1
if errorlevel 1 goto portable
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>&1
if errorlevel 1 goto portable
if not exist "dist\index.html" goto portable
if not exist "tools\start.mjs" goto portable
node.exe --experimental-strip-types tools\start.mjs --open
if errorlevel 1 (
  echo The service could not start. Check the message above, then try again.
  pause
)
exit /b
:portable
echo Install Node.js 24 LTS to run the background scheduler.
echo Opening the offline demo. It uses a separate browser database.
for /d %%D in (*) do if exist "%%D\*.zip" for %%F in ("%%D\*.html") do if exist "%%~fF" (
  start "" "%%~fF"
  exit /b
)
for %%F in ("*.html") do if exist "%%~fF" (
  start "" "%%~fF"
  exit /b
)
echo Open the standalone HTML in the delivery folder.
pause
