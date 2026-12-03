@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0CMP-HANDOVER.ps1" %*
exit /b %ERRORLEVEL%
