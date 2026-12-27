@echo off
chcp 65001 >nul
title RES AI Story Pro iOS
set "ELECTRON_RUN_AS_NODE="
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Installing dependencies...
  call npm install
)
start "" "node_modules\electron\dist\electron.exe" main.js
exit /b 0
