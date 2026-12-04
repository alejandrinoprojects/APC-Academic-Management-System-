@echo off
title APC AMS + phpMyAdmin (Tailscale)
cd /d "%~dp0"

netstat -ano | findstr ":3306 " | findstr "LISTENING" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo Starting MySQL on port 3306...
    start "XAMPP MySQL" /min "C:\xampp\mysql\bin\mysqld.exe" --defaults-file="C:\xampp\mysql\bin\my.ini" --standalone
    timeout /t 2 /nobreak >nul
)

netstat -ano | findstr ":80 " | findstr "LISTENING" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo Starting XAMPP Apache for phpMyAdmin on port 80...
    start "XAMPP Apache" /min "C:\xampp\apache\bin\httpd.exe"
    timeout /t 2 /nobreak >nul
)

set "DB_DRIVER=mysql"
set "DB_HOST=127.0.0.1"
set "DB_PORT=3306"
set "DB_NAME=apc_ams"
set "DB_USER=root"
set "DB_PASS="

netstat -ano | findstr ":8080 " | findstr "LISTENING" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo Starting APC AMS PHP server (MySQL) on port 8080...
    start "APC AMS PHP" /min ".local_php\php.exe" -S 127.0.0.1:8080 router.php
    timeout /t 2 /nobreak >nul
)

tailscale serve --bg --set-path=/ http://127.0.0.1:8080 >nul 2>&1
tailscale serve --bg --set-path=/phpmyadmin http://127.0.0.1:80/phpmyadmin >nul 2>&1

echo.
echo APC AMS (MySQL):  https://alejandrino.tail59ff90.ts.net/
echo phpMyAdmin:       https://alejandrino.tail59ff90.ts.net/phpmyadmin/
echo.
start "" "https://alejandrino.tail59ff90.ts.net/"
