@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul && (py -3 -c "import http.server" >nul 2>nul && (py -3 start.py & goto :done))
where node >nul 2>nul && (node start.mjs & goto :done)
where python >nul 2>nul && (python start.py & goto :done)
echo Install Python 3.9+ or Node.js 18+, then run this launcher.
:done
pause
