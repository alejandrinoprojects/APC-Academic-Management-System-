@echo off
setlocal
title APC AMS - PHP API Backend
cd /d "%~dp0"

set "PHP_BIN=php"
if exist "%~dp0.local_php\php.exe" set "PHP_BIN=%~dp0.local_php\php.exe"

if not defined DB_DRIVER set "DB_DRIVER=mysql"
if not defined DB_HOST set "DB_HOST=127.0.0.1"
if not defined DB_PORT set "DB_PORT=3306"
if not defined DB_NAME set "DB_NAME=apc_ams"
if not defined DB_USER set "DB_USER=root"
if not defined DB_PASS set "DB_PASS="

if /I "%~1"=="--sqlite" set "DB_DRIVER=sqlite"

netstat -ano | findstr ":8080 " | findstr "LISTENING" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo PHP backend already listening on http://127.0.0.1:8080
    exit /b 0
)

echo Starting APC AMS PHP backend on http://127.0.0.1:8080 (DB_DRIVER=%DB_DRIVER%, DB_NAME=%DB_NAME%) ...
"%PHP_BIN%" -S 127.0.0.1:8080 router.php
endlocal
