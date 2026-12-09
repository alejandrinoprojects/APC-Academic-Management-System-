# APC AMS — Start Both Local Qwen3.5-2B llama-server (:8082) and Unified AI Backend API (:8091)
param(
    [switch]$CpuOnly,
    [switch]$NoLora,
    [int]$LlmPort = 8082,
    [int]$ApiPort = 8091
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendRoot = Split-Path -Parent $ScriptDir
$RepoRoot = Split-Path -Parent $BackendRoot

$LlmScript = Join-Path $ScriptDir "start_qwen35_server.ps1"
$LlmArgs = @("-ExecutionPolicy", "Bypass", "-File", $LlmScript, "-Port", "$LlmPort")
if ($CpuOnly) { $LlmArgs += "-CpuOnly" }
if ($NoLora) { $LlmArgs += "-NoLora" }

Write-Host "Launching Qwen3.5-2B llama-server on :$LlmPort ..." -ForegroundColor Cyan
$LlmProc = Start-Process -FilePath "powershell.exe" -ArgumentList $LlmArgs -PassThru -WindowStyle Minimized

try {
    Write-Host "Waiting for llama-server readiness..." -ForegroundColor Yellow
    $ready = $false
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Seconds 1
        try {
            $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$LlmPort/health" -TimeoutSec 2 -UseBasicParsing
            if ($resp.StatusCode -eq 200) { $ready = $true; break }
        } catch {}
    }
    if (-not $ready) {
        Write-Warning "llama-server did not answer /health yet; starting API anyway."
    }
    Write-Host "Starting APC AMS AI Backend API on http://127.0.0.1:$ApiPort ..." -ForegroundColor Green
    $UvExe = Get-Command uv -ErrorAction SilentlyContinue
    if ($UvExe) {
        & $UvExe.Source run --with pymupdf --with opencv-python-headless --with rapidocr-onnxruntime python (Join-Path $BackendRoot "server.py") --port $ApiPort --llm-url "http://127.0.0.1:$LlmPort"
    } else {
        & python (Join-Path $BackendRoot "server.py") --port $ApiPort --llm-url "http://127.0.0.1:$LlmPort"
    }
} finally {
    if ($LlmProc -and -not $LlmProc.HasExited) {
        Stop-Process -Id $LlmProc.Id -Force -ErrorAction SilentlyContinue
    }
}
