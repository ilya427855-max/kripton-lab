@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0CHECK_STREAM_READY.ps1" %*
exit /b %errorlevel%
