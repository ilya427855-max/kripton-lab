@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0SETUP_KRIPTON_LAB.ps1" %*
exit /b %errorlevel%
