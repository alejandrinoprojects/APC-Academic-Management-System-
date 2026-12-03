@echo off
title APC Academic Management System
cd /d "%~dp0"

set "PHP_BIN=php"
if exist ".local_php\php.exe" (
    set "PHP_BIN=.local_php\php.exe"
)

netstat -ano | findstr ":8080 " | findstr "LISTENING" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo Server already running on http://127.0.0.1:8080
    start "" "http://127.0.0.1:8080"
    exit /b 0
)

echo Starting APC Academic Management System (PHP + SQLite) on http://127.0.0.1:8080 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start "" "http://127.0.0.1:8080""
"%PHP_BIN%" -S 127.0.0.1:8080 router.php
