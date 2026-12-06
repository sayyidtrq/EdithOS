@echo off
cd /d "%~dp0"
where node >/dev/null 2>/dev/null || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
start "" /b cmd /c "timeout /t 2 /nobreak >/dev/null & start http://127.0.0.1:4321"
node server.js
pause
