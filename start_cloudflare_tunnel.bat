@echo off
title APC AMS - Host 3: Cloudflare Tunnel
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File "%~dp0scripts\host_core.ps1" -Mode cloudflare %*
