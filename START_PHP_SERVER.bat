@echo off
title APC AMS React - PHP API Backend
cd /d "%~dp0"

set "PHP_BIN=php"
if exist ".local_php\php.exe" (
    set "PHP_BIN=.local_php\php.exe"
) else if exist "..\APC-Academic-Management-System-\.local_php\php.exe" (
    set "PHP_BIN=..\APC-Academic-Management-System-\.local_php\php.exe"
)

netstat -ano | findstr ":8080 " | findstr "LISTENING" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo PHP backend already listening on http://127.0.0.1:8080
    exit /b 0
)

echo Starting APC AMS PHP + SQLite backend on http://127.0.0.1:8080 ...
"%PHP_BIN%" -S 127.0.0.1:8080 router.php
