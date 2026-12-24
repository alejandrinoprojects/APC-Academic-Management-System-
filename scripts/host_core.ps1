# APC AMS — Unified 3-Host Orchestrator
# Modes:
#   dev        -> Localhost Vite dev server (:5173) + PHP API (:8080, MySQL apc_ams) + phpMyAdmin (:80) + AI Backend (:8091)
#   tailscale  -> Built SPA Gateway (:8088) + PHP API (:8080, MySQL apc_ams) + phpMyAdmin (:80) via Tailscale HTTPS
#   cloudflare -> Built SPA Gateway (:8088) + PHP API (:8080, MySQL apc_ams) via Cloudflare Tunnel (Quick or Named; no phpMyAdmin)
#   stop       -> Cleanly stops APC AMS services (and gracefully shuts down XAMPP MySQL/Apache when -StopXampp is passed)

param(
    [ValidateSet("dev", "tailscale", "cloudflare", "stop")]
    [string]$Mode = "dev",
    [switch]$NoAi,
    [switch]$Rebuild,
    [switch]$Sqlite,
    [switch]$Funnel,
    [switch]$NoBrowser,
    [switch]$StopXampp
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $RepoRoot

# ---------------------------------------------------------------------------
# 1. Load optional .env.host overrides
# ---------------------------------------------------------------------------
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

$XamppDir     = if ($env:XAMPP_DIR)    { $env:XAMPP_DIR }          else { "C:\xampp" }
$DbDriver     = if ($Sqlite)           { "sqlite" } elseif ($env:DB_DRIVER) { $env:DB_DRIVER } else { "mysql" }
$DbHost       = if ($env:DB_HOST)      { $env:DB_HOST }            else { "127.0.0.1" }
$DbPort       = if ($env:DB_PORT)      { [int]$env:DB_PORT }       else { 3306 }
$DbName       = if ($env:DB_NAME)      { $env:DB_NAME }            else { "apc_ams" }
$DbUser       = if ($env:DB_USER)      { $env:DB_USER }            else { "root" }
$DbPass       = if ($env:DB_PASS)      { $env:DB_PASS }            else { "" }

$PhpPort      = if ($env:PHP_PORT)     { [int]$env:PHP_PORT }      else { 8080 }
$GatewayPort  = if ($env:GATEWAY_PORT) { [int]$env:GATEWAY_PORT }  else { 8088 }
$VitePort     = if ($env:VITE_PORT)    { [int]$env:VITE_PORT }     else { 5173 }
$LlmPort      = if ($env:LLM_PORT)     { [int]$env:LLM_PORT }      else { 8082 }
$AiPort       = if ($env:AI_PORT)      { [int]$env:AI_PORT }       else { 8091 }

$UseFunnel    = $Funnel -or ($env:TAILSCALE_FUNNEL -eq "1")
$CfToken      = $env:CLOUDFLARE_TUNNEL_TOKEN
$CfName       = $env:CLOUDFLARE_TUNNEL_NAME

# ---------------------------------------------------------------------------
# 2. Helpers
# ---------------------------------------------------------------------------
function Test-PortOpen([string]$HostName, [int]$Port) {
    try {
        $tcp = New-Object System.Net.Sockets.TcpClient
        $iar = $tcp.BeginConnect($HostName, $Port, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(400, $false)
        if ($ok -and $tcp.Connected) { $tcp.EndConnect($iar); $tcp.Close(); return $true }
        $tcp.Close()
        return $false
    } catch {
        return $false
    }
}

function Wait-Port([string]$HostName, [int]$Port, [int]$Seconds = 15) {
    $iters = $Seconds * 2
    for ($i = 0; $i -lt $iters; $i++) {
        if (Test-PortOpen $HostName $Port) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Stop-ProcessOnPort([int]$Port) {
    $lines = netstat -ano | Select-String ":$Port\s+.*LISTENING"
    foreach ($ln in $lines) {
        $tokens = ($ln.ToString().Trim() -split "\s+")
        $procId = $tokens[-1]
        if ($procId -match "^\d+$" -and [int]$procId -gt 0) {
            Stop-Process -Id ([int]$procId) -Force -ErrorAction SilentlyContinue
        }
    }
}

function Resolve-PhpExe {
    $local = Join-Path $RepoRoot ".local_php\php.exe"
    if (Test-Path $local) { return $local }
    $cmd = Get-Command php -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    throw "PHP binary not found at $local or on PATH."
}

function Resolve-CloudflaredExe {
    $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($cand in @(
        "C:\Program Files (x86)\cloudflared\cloudflared.exe",
        "C:\Program Files\cloudflared\cloudflared.exe"
    )) {
        if (Test-Path $cand) { return $cand }
    }
    throw "cloudflared.exe not found. Install Cloudflare Tunnel (winget install Cloudflare.cloudflared)."
}

# ---------------------------------------------------------------------------
# 3. Stop Mode
# ---------------------------------------------------------------------------
if ($Mode -eq "stop") {
    Write-Host "Stopping APC AMS local host services..." -ForegroundColor Yellow
    foreach ($p in @($VitePort, $GatewayPort, $PhpPort, $AiPort, $LlmPort)) {
        Stop-ProcessOnPort $p
    }
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

    if ($StopXampp) {
        $mysqlAdmin = Join-Path $XamppDir "mysql\bin\mysqladmin.exe"
        if ((Test-PortOpen $DbHost $DbPort) -and (Test-Path $mysqlAdmin)) {
            Write-Host "Gracefully shutting down XAMPP MySQL..." -ForegroundColor Cyan
            $adminArgs = @("-h", $DbHost, "-P", "$DbPort", "-u", $DbUser)
            if ($DbPass) { $adminArgs += "-p$DbPass" }
            & $mysqlAdmin @adminArgs shutdown >$null 2>&1
            Start-Sleep -Seconds 2
        }
        Get-Process httpd -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Stopped APC AMS services." -ForegroundColor Green
    exit 0
}

# ---------------------------------------------------------------------------
# 4. Shared Infrastructure: XAMPP MySQL, XAMPP Apache (phpMyAdmin), PHP API
# ---------------------------------------------------------------------------
function Ensure-MySql {
    if ($DbDriver -ne "mysql") { return }
    $mysqlExe  = Join-Path $XamppDir "mysql\bin\mysql.exe"
    $mysqldExe = Join-Path $XamppDir "mysql\bin\mysqld.exe"
    $myIni     = Join-Path $XamppDir "mysql\bin\my.ini"

    $probeArgs = @("-h", $DbHost, "-P", "$DbPort", "-u", $DbUser)
    if ($DbPass) { $probeArgs += "-p$DbPass" }

    if (-not (Test-PortOpen $DbHost $DbPort)) {
        if (-not (Test-Path $mysqldExe)) {
            throw "MySQL is not listening on ${DbHost}:${DbPort} and $mysqldExe was not found."
        }
        Write-Host "[MySQL] Starting XAMPP MariaDB/MySQL on ${DbHost}:${DbPort}..." -ForegroundColor Cyan
        Start-Process -FilePath $mysqldExe -ArgumentList "--defaults-file=`"$myIni`"", "--standalone", "--innodb-buffer-pool-load-at-startup=0", "--innodb-buffer-pool-dump-at-shutdown=0", "--innodb-use-native-aio=0" -WindowStyle Minimized
        if (-not (Wait-Port $DbHost $DbPort 20)) {
            throw "MySQL failed to start on ${DbHost}:${DbPort}."
        }
        Start-Sleep -Seconds 1
    } else {
        Write-Host "[MySQL] Already listening on ${DbHost}:${DbPort} (db=$DbName)" -ForegroundColor DarkGray
    }

    if (Test-Path $mysqlExe) {
        $dbCheck = & $mysqlExe @probeArgs -N -s -e "SHOW DATABASES LIKE '$DbName';" 2>$null
        if ($LASTEXITCODE -ne 0) {
            throw "Could not authenticate to MySQL at ${DbHost}:${DbPort} as '$DbUser'. Check .env.host DB_USER/DB_PASS."
        }
        if (-not $dbCheck) {
            Write-Host "[MySQL] Database '$DbName' not found; syncing from schema_mysql.sql + mysql_seed.sql..." -ForegroundColor Yellow
            & (Join-Path $RepoRoot "scripts\sync_mysql.ps1") -KeepRunning
        }
    }
}

function Ensure-PhpMyAdmin {
    if (Test-PortOpen "127.0.0.1" 80) {
        Write-Host "[phpMyAdmin] XAMPP Apache already listening on :80" -ForegroundColor DarkGray
        return
    }
    $httpdExe = Join-Path $XamppDir "apache\bin\httpd.exe"
    if (-not (Test-Path $httpdExe)) {
        Write-Warning "XAMPP Apache not found at $httpdExe; phpMyAdmin will be unavailable."
        return
    }
    Write-Host "[phpMyAdmin] Starting XAMPP Apache on :80..." -ForegroundColor Cyan
    Start-Process -FilePath $httpdExe -WindowStyle Minimized
    if (-not (Wait-Port "127.0.0.1" 80 10)) {
        Write-Warning "Apache did not open port 80 within 10s (check if another service owns port 80)."
    }
}

function Ensure-PhpApi {
    $phpExe = Resolve-PhpExe
    $needsStart = $true

    if (Test-PortOpen "127.0.0.1" $PhpPort) {
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:$PhpPort/ams_api/v1/health" -TimeoutSec 2
            $runningDriver = $health.data.driver
            if ($runningDriver -and $runningDriver -ne $DbDriver) {
                Write-Host "[PHP API] Restarting :$PhpPort to switch DB driver ($runningDriver -> $DbDriver)..." -ForegroundColor Yellow
                Stop-ProcessOnPort $PhpPort
                Start-Sleep -Milliseconds 600
            } else {
                Write-Host "[PHP API] Already listening on :$PhpPort (driver=$($runningDriver))" -ForegroundColor DarkGray
                $needsStart = $false
            }
        } catch {
            Write-Host "[PHP API] Existing listener on :$PhpPort did not answer /health; restarting..." -ForegroundColor Yellow
            Stop-ProcessOnPort $PhpPort
            Start-Sleep -Milliseconds 600
        }
    }

    if ($needsStart) {
        Write-Host "[PHP API] Starting PHP API on http://127.0.0.1:$PhpPort (DB_DRIVER=$DbDriver, DB_NAME=$DbName)..." -ForegroundColor Cyan
        $env:DB_DRIVER = $DbDriver
        $env:DB_HOST   = $DbHost
        $env:DB_PORT   = "$DbPort"
        $env:DB_NAME   = $DbName
        $env:DB_USER   = $DbUser
        $env:DB_PASS   = $DbPass
        Start-Process -FilePath $phpExe -ArgumentList "-S", "127.0.0.1:$PhpPort", "router.php" -WorkingDirectory $RepoRoot -WindowStyle Minimized
        if (-not (Wait-Port "127.0.0.1" $PhpPort 10)) {
            throw "PHP API failed to bind http://127.0.0.1:$PhpPort."
        }
    }
}

function Ensure-AiStack {
    if ($NoAi) {
        Write-Host "[AI] Skipped (-NoAi)" -ForegroundColor DarkGray
        return
    }
    $llamaExe = Join-Path $RepoRoot "ai_backend\bin\llama-server.exe"
    $modelPath = Join-Path $RepoRoot "ai_backend\models\Qwen3.5-2B-UD-Q4_K_XL.gguf"
    $mmprojPath = Join-Path $RepoRoot "ai_backend\models\mmproj-F16.gguf"
    $loraPath = Join-Path $RepoRoot "ai_backend\models\qwen35_2b_ched_lora.gguf"

    if (-not (Test-PortOpen "127.0.0.1" $LlmPort)) {
        if ((Test-Path $llamaExe) -and (Test-Path $modelPath)) {
            Write-Host "[AI LLM] Starting Qwen3.5-2B llama-server on :$LlmPort..." -ForegroundColor Cyan
            $llmArgs = @(
                "-m", $modelPath,
                "--device", "Vulkan0",
                "-ngl", "99",
                "--port", "$LlmPort",
                "--host", "127.0.0.1",
                "-c", "16384",
                "--alias", "qwen3.5-2b-ched"
            )
            if (Test-Path $mmprojPath) {
                $llmArgs += @("--mmproj", $mmprojPath, "--image-min-tokens", "1024", "--image-max-tokens", "2048")
            }
            if (Test-Path $loraPath) {
                $llmArgs += @("--lora", $loraPath)
            }
            Start-Process -FilePath $llamaExe -ArgumentList $llmArgs -WorkingDirectory $RepoRoot -WindowStyle Minimized
        } else {
            Write-Warning "[AI LLM] Skipped (missing ai_backend\bin\llama-server.exe or Qwen3.5-2B GGUF)."
        }
    } else {
        Write-Host "[AI LLM] Already listening on :$LlmPort" -ForegroundColor DarkGray
    }

    if (-not (Test-PortOpen "127.0.0.1" $AiPort)) {
        $uvCmd = Get-Command uv -ErrorAction SilentlyContinue
        Write-Host "[AI API] Starting Python AI Backend on :$AiPort..." -ForegroundColor Cyan
        if ($uvCmd) {
            $aiCmd = "uv run --with pymupdf --with opencv-python-headless --with rapidocr-onnxruntime python -u ai_backend\server.py --port $AiPort --llm-url http://127.0.0.1:$LlmPort"
            Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $aiCmd -WorkingDirectory $RepoRoot -WindowStyle Minimized
        } else {
            Start-Process -FilePath "python" -ArgumentList "-u", "ai_backend\server.py", "--port", "$AiPort", "--llm-url", "http://127.0.0.1:$LlmPort" -WorkingDirectory $RepoRoot -WindowStyle Minimized
        }
    } else {
        Write-Host "[AI API] Already listening on :$AiPort" -ForegroundColor DarkGray
    }
}

function Ensure-DistBuild {
    $distIndex = Join-Path $RepoRoot "dist\index.html"
    if ($Rebuild -or -not (Test-Path $distIndex)) {
        Write-Host "[Build] Building production Vite bundle (dist/)..." -ForegroundColor Cyan
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw "Vite production build failed." }
    }
}

function Ensure-Gateway {
    if (Test-PortOpen "127.0.0.1" $GatewayPort) {
        Write-Host "[Gateway] Already listening on :$GatewayPort" -ForegroundColor DarkGray
        return
    }
    Write-Host "[Gateway] Starting async reverse proxy gateway on http://127.0.0.1:$GatewayPort..." -ForegroundColor Cyan
    $gwScript = Join-Path $RepoRoot "scripts\gateway.mjs"
    Start-Process -FilePath "node" -ArgumentList $gwScript, "--host", "127.0.0.1", "--port", "$GatewayPort", "--php-target", "http://127.0.0.1:$PhpPort", "--ai-target", "http://127.0.0.1:$AiPort" -WorkingDirectory $RepoRoot -WindowStyle Minimized
    if (-not (Wait-Port "127.0.0.1" $GatewayPort 10)) {
        throw "Gateway failed to start on http://127.0.0.1:$GatewayPort."
    }
}

# ---------------------------------------------------------------------------
# 5. Execute Selected Host Mode
# ---------------------------------------------------------------------------
Ensure-MySql

switch ($Mode) {
    "dev" {
        Ensure-PhpMyAdmin
        Ensure-PhpApi
        Ensure-AiStack

        $env:VITE_API_TARGET        = "http://127.0.0.1:$PhpPort"
        $env:VITE_AI_TARGET         = "http://127.0.0.1:$AiPort"
        $env:VITE_PHPMYADMIN_TARGET = "http://127.0.0.1:80"

        Write-Host ""
        Write-Host "============================================================" -ForegroundColor Green
        Write-Host " APC AMS — HOST 1: LOCALHOST DEV (MySQL / phpMyAdmin)" -ForegroundColor Green
        Write-Host "============================================================" -ForegroundColor Green
        Write-Host " App (Vite HMR) : http://127.0.0.1:$VitePort"
        Write-Host " phpMyAdmin     : http://127.0.0.1/phpmyadmin/"
        Write-Host " PHP API (MySQL): http://127.0.0.1:$PhpPort/ams_api/v1/health"
        Write-Host " AI Backend     : http://127.0.0.1:$AiPort/health (via /ai_api)"
        Write-Host "============================================================" -ForegroundColor Green
        Write-Host ""

        if (-not $NoBrowser) {
            Start-Process "http://127.0.0.1:$VitePort"
        }
        & npm run dev -- --host 127.0.0.1 --port $VitePort
    }

    "tailscale" {
        Ensure-PhpMyAdmin
        Ensure-PhpApi
        Ensure-DistBuild
        Ensure-Gateway
        Ensure-AiStack

        $tsCmd = Get-Command tailscale -ErrorAction SilentlyContinue
        if (-not $tsCmd) { throw "tailscale CLI not found on PATH." }

        if ($UseFunnel) {
            Write-Host "[Tailscale] Publishing / and /phpmyadmin via Tailscale Funnel (public HTTPS)..." -ForegroundColor Yellow
            & tailscale funnel --bg --yes --set-path=/ "http://127.0.0.1:$GatewayPort" | Out-Null
            & tailscale funnel --bg --yes --set-path=/phpmyadmin "http://127.0.0.1:80/phpmyadmin" | Out-Null
        } else {
            Write-Host "[Tailscale] Publishing / and /phpmyadmin via Tailscale Serve (tailnet HTTPS)..." -ForegroundColor Cyan
            & tailscale serve --bg --yes --set-path=/ "http://127.0.0.1:$GatewayPort" | Out-Null
            & tailscale serve --bg --yes --set-path=/phpmyadmin "http://127.0.0.1:80/phpmyadmin" | Out-Null
        }

        $tsJson = (& tailscale status --self --json) | ConvertFrom-Json
        $tsHost = ($tsJson.Self.DNSName -replace '\.$', '')
        $siteUrl = if ($tsHost) { "https://$tsHost/" } else { "http://127.0.0.1:$GatewayPort/" }
        $pmaUrl  = if ($tsHost) { "https://$tsHost/phpmyadmin/" } else { "http://127.0.0.1/phpmyadmin/" }

        Write-Host ""
        Write-Host "============================================================" -ForegroundColor Cyan
        Write-Host " APC AMS — HOST 2: TAILSCALE (Site + phpMyAdmin)" -ForegroundColor Cyan
        Write-Host "============================================================" -ForegroundColor Cyan
        Write-Host " Site (HTTPS)   : $siteUrl"
        Write-Host " phpMyAdmin     : $pmaUrl"
        Write-Host " Local Gateway  : http://127.0.0.1:$GatewayPort"
        Write-Host " PHP API (MySQL): http://127.0.0.1:$PhpPort (db=$DbName)"
        Write-Host "============================================================" -ForegroundColor Cyan
        Write-Host ""
        & tailscale serve status
        if (-not $NoBrowser) {
            Start-Process $siteUrl
        }
    }

    "cloudflare" {
        Ensure-PhpApi
        Ensure-DistBuild
        Ensure-Gateway
        Ensure-AiStack

        $cfExe = Resolve-CloudflaredExe
        Write-Host ""
        Write-Host "============================================================" -ForegroundColor Magenta
        Write-Host " APC AMS — HOST 3: CLOUDFLARE TUNNEL (Site + AI API)" -ForegroundColor Magenta
        Write-Host "============================================================" -ForegroundColor Magenta
        Write-Host " Origin Gateway : http://127.0.0.1:$GatewayPort (phpMyAdmin NOT exposed)"
        Write-Host " PHP API (MySQL): http://127.0.0.1:$PhpPort (db=$DbName)"
        if ($CfToken) {
            Write-Host " Tunnel Mode    : Named Tunnel (CLOUDFLARE_TUNNEL_TOKEN)"
            Write-Host "============================================================" -ForegroundColor Magenta
            & $cfExe tunnel --no-autoupdate run --token $CfToken
        } elseif ($CfName) {
            Write-Host " Tunnel Mode    : Named Tunnel ($CfName)"
            Write-Host "============================================================" -ForegroundColor Magenta
            & $cfExe tunnel --no-autoupdate run $CfName
        } else {
            Write-Host " Tunnel Mode    : Quick Tunnel (instant *.trycloudflare.com HTTPS)"
            Write-Host " Press Ctrl+C in this window to close the Cloudflare Tunnel."
            Write-Host "============================================================" -ForegroundColor Magenta
            & $cfExe tunnel --no-autoupdate --url "http://127.0.0.1:$GatewayPort"
        }
    }
}
