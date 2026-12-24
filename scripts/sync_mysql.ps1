# Syncs XAMPP MySQL / MariaDB `apc_ams` database with database/schema_mysql.sql and database/mysql_seed.sql
param(
    [string]$DbHost = "",
    [int]$DbPort = 0,
    [string]$DbName = "",
    [string]$DbUser = "",
    [string]$DbPass = "",
    [string]$XamppDir = "",
    [switch]$KeepRunning
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

# Load optional .env.host overrides
$EnvFile = Join-Path $RepoRoot ".env.host"
if (Test-Path $EnvFile) {
    Get-Content $EnvFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $parts = $line.Split("=", 2)
            $k = $parts[0].Trim()
            $v = $parts[1].Trim().Trim('"').Trim("'")
            if (-not [Environment]::GetEnvironmentVariable($k)) {
                [Environment]::SetEnvironmentVariable($k, $v, "Process")
            }
        }
    }
}

if (-not $DbHost)   { $DbHost   = if ($env:DB_HOST)   { $env:DB_HOST }   else { "127.0.0.1" } }
if ($DbPort -le 0)  { $DbPort   = if ($env:DB_PORT)   { [int]$env:DB_PORT } else { 3306 } }
if (-not $DbName)   { $DbName   = if ($env:DB_NAME)   { $env:DB_NAME }   else { "apc_ams" } }
if (-not $DbUser)   { $DbUser   = if ($env:DB_USER)   { $env:DB_USER }   else { "root" } }
if (-not $DbPass -and $env:DB_PASS) { $DbPass = $env:DB_PASS }
if (-not $XamppDir) { $XamppDir = if ($env:XAMPP_DIR) { $env:XAMPP_DIR } else { "C:\xampp" } }

$MysqldExe     = Join-Path $XamppDir "mysql\bin\mysqld.exe"
$MysqlExe      = Join-Path $XamppDir "mysql\bin\mysql.exe"
$MysqlAdminExe = Join-Path $XamppDir "mysql\bin\mysqladmin.exe"
$MyIni         = Join-Path $XamppDir "mysql\bin\my.ini"

if (-not (Test-Path $MysqlExe)) {
    $Found = Get-Command mysql -ErrorAction SilentlyContinue
    if ($Found) { $MysqlExe = $Found.Source } else { throw "mysql.exe not found in $XamppDir\mysql\bin or PATH." }
}

$CommonArgs = @("-h", $DbHost, "-P", "$DbPort", "-u", $DbUser, "--default-character-set=utf8mb4")
if ($DbPass) { $CommonArgs += "-p$DbPass" }

function Test-MysqlReady {
    try {
        & $MysqlExe @CommonArgs -e "SELECT 1;" >$null 2>&1
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

$StartedByScript = $false
if (-not (Test-MysqlReady)) {
    if (Test-Path $MysqldExe) {
        Write-Host "Starting XAMPP MySQL on ${DbHost}:${DbPort}..." -ForegroundColor Cyan
        Start-Process -FilePath $MysqldExe -ArgumentList "--defaults-file=`"$MyIni`"", "--standalone", "--innodb-buffer-pool-load-at-startup=0", "--innodb-buffer-pool-dump-at-shutdown=0", "--innodb-use-native-aio=0" -WindowStyle Minimized
        $StartedByScript = $true
        $ready = $false
        for ($i = 0; $i -lt 40; $i++) {
            Start-Sleep -Milliseconds 500
            if (Test-MysqlReady) { $ready = $true; break }
        }
        if (-not $ready) { throw "MySQL did not become ready on ${DbHost}:${DbPort} within 20s." }
        # Allow InnoDB buffer pool / crash recovery threads to settle cleanly
        Start-Sleep -Seconds 2
    } else {
        throw "MySQL is not listening on ${DbHost}:${DbPort} and $MysqldExe was not found."
    }
}

try {
    $SchemaSql = (Join-Path $RepoRoot "database\schema_mysql.sql") -replace '\\', '/'
    $SeedSql   = (Join-Path $RepoRoot "database\mysql_seed.sql") -replace '\\', '/'

    Write-Host "Recreating database '$DbName'..." -ForegroundColor Cyan
    & $MysqlExe @CommonArgs -e "SET FOREIGN_KEY_CHECKS=0; DROP DATABASE IF EXISTS ``$DbName``; CREATE DATABASE ``$DbName`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
    if ($LASTEXITCODE -ne 0) { throw "Failed to recreate database '$DbName'." }

    Write-Host "Applying schema: database\schema_mysql.sql ..." -ForegroundColor Cyan
    & $MysqlExe @CommonArgs $DbName -e "SOURCE $SchemaSql;"
    if ($LASTEXITCODE -ne 0) { throw "Failed applying schema_mysql.sql." }

    Write-Host "Importing seed: database\mysql_seed.sql ..." -ForegroundColor Cyan
    & $MysqlExe @CommonArgs $DbName -e "SOURCE $SeedSql;"
    if ($LASTEXITCODE -ne 0) { throw "Failed importing mysql_seed.sql." }

    Write-Host "Verifying MySQL database '$DbName'..." -ForegroundColor Green
    $VerifySql = @"
SELECT
  (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DbName' AND table_type='BASE TABLE') AS tables_count,
  (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DbName' AND table_type='VIEW') AS views_count,
  (SELECT COUNT(*) FROM schools) AS schools,
  (SELECT COUNT(*) FROM programs) AS programs,
  (SELECT COUNT(*) FROM users) AS users,
  (SELECT COUNT(*) FROM courses) AS courses,
  (SELECT COUNT(*) FROM user_sessions) AS user_sessions,
  (SELECT COUNT(*) FROM ched_import_staging) AS ched_staging;
"@
    & $MysqlExe @CommonArgs $DbName -e $VerifySql
    if ($LASTEXITCODE -ne 0) { throw "Verification query failed." }
    Write-Host "XAMPP MySQL '$DbName' synced successfully." -ForegroundColor Green
} finally {
    if ($StartedByScript -and -not $KeepRunning -and (Test-Path $MysqlAdminExe)) {
        Write-Host "Shutting down temporary mysqld cleanly..." -ForegroundColor DarkGray
        $AdminArgs = @("-h", $DbHost, "-P", "$DbPort", "-u", $DbUser)
        if ($DbPass) { $AdminArgs += "-p$DbPass" }
        & $MysqlAdminExe @AdminArgs shutdown >$null 2>&1
        Start-Sleep -Seconds 2
    }
}
