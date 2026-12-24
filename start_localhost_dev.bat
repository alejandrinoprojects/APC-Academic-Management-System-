@echo off
title APC AMS - Host 1: Localhost Dev (MySQL / phpMyAdmin)
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File "%~dp0scripts\host_core.ps1" -Mode dev %*
