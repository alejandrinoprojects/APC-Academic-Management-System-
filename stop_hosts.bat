@echo off
title APC AMS - Stop All Local Host Services
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File "%~dp0scripts\host_core.ps1" -Mode stop -StopXampp %*
pause
