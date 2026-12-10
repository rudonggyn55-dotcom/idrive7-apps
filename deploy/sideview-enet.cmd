@echo off
setlocal
chcp 65001 >nul
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
if not exist "%~dp0runtime\python.exe" (
    echo [ERROR] Missing runtime\python.exe. Copy the complete deploy folder.
    pause
    exit /b 1
)
"%~dp0runtime\python.exe" "%~dp0sideview-enet.py" %*
set "sideview_exit_code=%errorlevel%"
if "%~1"=="" pause
exit /b %sideview_exit_code%
