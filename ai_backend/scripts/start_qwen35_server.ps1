# APC AMS — Local Qwen3.5-2B (Q4_K_XL + Vision mmproj + Fine-Tuned CHED LoRA) via llama.cpp Vulkan
# OpenAI-compatible server on http://127.0.0.1:8082
# Usage:
#   .\ai_backend\scripts\start_qwen35_server.ps1
#   .\ai_backend\scripts\start_qwen35_server.ps1 -NoLora
#   .\ai_backend\scripts\start_qwen35_server.ps1 -CpuOnly

param(
    [switch]$CpuOnly,
    [switch]$NoLora,
    [string]$LoraPath = "",
    [int]$Port = 8082,
    [int]$ContextSize = 16384,
    [int]$ImageMinTokens = 1024,
    [int]$ImageMaxTokens = 2048
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendRoot = Split-Path -Parent $ScriptDir
$RepoRoot = Split-Path -Parent $BackendRoot
$WorkspaceRoot = Split-Path -Parent $RepoRoot

$ServerExe = Join-Path $BackendRoot "bin\llama-server.exe"
if (-not (Test-Path $ServerExe)) {
    $ServerExe = Join-Path $WorkspaceRoot "APC-Academic-Management-System-\local_llm\llama_cpp\llama-server.exe"
}
if (-not (Test-Path $ServerExe)) { throw "Missing llama-server.exe" }

$ModelPath = Join-Path $BackendRoot "models\Qwen3.5-2B-UD-Q4_K_XL.gguf"
$MmprojPath = Join-Path $BackendRoot "models\mmproj-F16.gguf"
if (-not (Test-Path $ModelPath)) {
    $HfRoot = if ($env:HF_HOME) { $env:HF_HOME } else { "D:\.hf_cache" }
    $SnapDir = Join-Path $HfRoot "hub\models--unsloth--Qwen3.5-2B-GGUF\snapshots"
    $FoundModel = Get-ChildItem -Path $SnapDir -Recurse -Filter "*Qwen3.5-2B*.gguf" -ErrorAction SilentlyContinue | Select-Object -Last 1
    $FoundMmproj = Get-ChildItem -Path $SnapDir -Recurse -Filter "*mmproj*.gguf" -ErrorAction SilentlyContinue | Select-Object -Last 1
    if ($FoundModel) { $ModelPath = $FoundModel.FullName }
    if ($FoundMmproj) { $MmprojPath = $FoundMmproj.FullName }
}
if (-not (Test-Path $ModelPath)) { throw "Missing Qwen3.5-2B GGUF model" }

$DefaultLora = Join-Path $BackendRoot "models\qwen35_2b_ched_lora.gguf"
$GpuLayers = if ($CpuOnly) { "0" } else { "99" }

$ArgsList = @(
    "-m", $ModelPath,
    "--host", "127.0.0.1",
    "--port", "$Port",
    "-c", "$ContextSize",
    "-ngl", $GpuLayers,
    "--alias", "qwen3.5-2b-ched"
)
if (-not $CpuOnly) {
    $ArgsList += @("--device", "Vulkan0")
}
if ($MmprojPath -and (Test-Path $MmprojPath)) {
    $ArgsList += @(
        "--mmproj", $MmprojPath,
        "--image-min-tokens", "$ImageMinTokens",
        "--image-max-tokens", "$ImageMaxTokens"
    )
}
if (-not $NoLora) {
    if (-not $LoraPath -and (Test-Path $DefaultLora)) { $LoraPath = $DefaultLora }
    if ($LoraPath -and (Test-Path $LoraPath)) {
        $ArgsList += @("--lora", $LoraPath)
        Write-Host "Applying fine-tuned Qwen3.5 CHED LoRA: $LoraPath" -ForegroundColor Green
    }
}

$ModeLabel = if ($CpuOnly) { "CPU-only" } else { "Vulkan0 + CPU (ngl=$GpuLayers)" }
Write-Host "Starting Qwen3.5-2B [$ModeLabel] on http://127.0.0.1:$Port ..." -ForegroundColor Cyan
& $ServerExe @ArgsList
