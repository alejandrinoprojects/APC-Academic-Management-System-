@echo off
title APC AMS - Host 2: Tailscale (Site + phpMyAdmin)
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File "%~dp0scripts\host_core.ps1" -Mode tailscale %*
pause
