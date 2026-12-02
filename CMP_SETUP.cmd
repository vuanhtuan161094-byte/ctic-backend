@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0scripts\install\CMP-CLEAN-INSTALL.ps1" -Mode Setup %*
exit /b %ERRORLEVEL%
