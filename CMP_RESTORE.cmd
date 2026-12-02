@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0scripts\install\CMP-RESTORE-DRILL.ps1" %*
exit /b %ERRORLEVEL%
