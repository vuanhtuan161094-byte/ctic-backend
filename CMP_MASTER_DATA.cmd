@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0scripts\install\CMP-MASTER-DATA.ps1" %*
exit /b %ERRORLEVEL%
