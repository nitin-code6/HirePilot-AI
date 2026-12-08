@echo off
echo ========================================================
echo           HirePilot AI - Starting Local Servers
echo ========================================================
echo Starting Backend (FastAPI on Port 8000)...
start "HirePilot Backend" "%~dp0run_backend.bat"

echo Starting Frontend (Vite on Port 5173)...
start "HirePilot Frontend" "%~dp0run_frontend.bat"

echo.
echo ========================================================
echo Servers are launching in separate windows!
echo Frontend: http://localhost:5173
echo Backend:  http://127.0.0.1:8000
echo Demo login: admin@hirepilot.ai / admin123
echo ========================================================
