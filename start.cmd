@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Install Node.js 22.14+ LTS from nodejs.org and restart. & pause & exit /b 1)
if not exist node_modules\electron\dist\electron.exe (call npm ci || (pause & exit /b 1))
call npm start
if errorlevel 1 pause
