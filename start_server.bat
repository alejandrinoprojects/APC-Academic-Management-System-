@echo off
setlocal
title APC AMS - Start All Servers
cd /d "%~dp0"

REM --- Resolve PHP binary ---
set "PHP_EXE="
if exist "%~dp0.local_php\php.exe" (
    set "PHP_EXE=%~dp0.local_php\php.exe"
) else if exist "%~dp0..\APC-Academic-Management-System-\.local_php\php.exe" (
    set "PHP_EXE=%~dp0..\APC-Academic-Management-System-\.local_php\php.exe"
) else (
    for /f "delims=" %%P in ('where php 2^>nul') do if not defined PHP_EXE set "PHP_EXE=%%P"
)

REM --- Resolve llama-server binary ---
set "LLAMA_EXE="
if exist "%~dp0ai_backend\bin\llama-server.exe" (
    set "LLAMA_EXE=%~dp0ai_backend\bin\llama-server.exe"
) else if exist "%~dp0..\APC-Academic-Management-System-\local_llm\llama_cpp\llama-server.exe" (
    set "LLAMA_EXE=%~dp0..\APC-Academic-Management-System-\local_llm\llama_cpp\llama-server.exe"
) else (
    for /f "delims=" %%L in ('where llama-server 2^>nul') do if not defined LLAMA_EXE set "LLAMA_EXE=%%L"
)

REM --- Resolve Qwen3.5-2B GGUF + vision mmproj (prefer local ai_backend\models, fallback to HF cache) ---
set "MODEL_PATH=%~dp0ai_backend\models\Qwen3.5-2B-UD-Q4_K_XL.gguf"
set "MMPROJ_PATH=%~dp0ai_backend\models\mmproj-F16.gguf"
if not exist "%MODEL_PATH%" (
    set "HF_ROOT=%HF_HOME%"
    if not defined HF_ROOT set "HF_ROOT=D:\.hf_cache"
    for /f "delims=" %%F in ('dir /b /s "%HF_ROOT%\hub\models--unsloth--Qwen3.5-2B-GGUF\snapshots\*Qwen3.5-2B*.gguf" 2^>nul') do set "MODEL_PATH=%%F"
    for /f "delims=" %%M in ('dir /b /s "%HF_ROOT%\hub\models--unsloth--Qwen3.5-2B-GGUF\snapshots\*mmproj*.gguf" 2^>nul') do set "MMPROJ_PATH=%%M"
)

set "LORA=%~dp0ai_backend\models\qwen35_2b_ched_lora.gguf"
set "LLM_ARGS=-m "%MODEL_PATH%" --device Vulkan0 -ngl 99 --port 8082 --host 127.0.0.1 -c 16384 --alias qwen3.5-2b-ched"
if exist "%MMPROJ_PATH%" set "LLM_ARGS=%LLM_ARGS% --mmproj "%MMPROJ_PATH%" --image-min-tokens 1024 --image-max-tokens 2048"
if exist "%LORA%" set "LLM_ARGS=%LLM_ARGS% --lora "%LORA%""

echo Starting APC AMS stack...

if not defined PHP_EXE (
    echo [!] PHP executable not found. Install PHP or place it in .local_php\php.exe
) else (
    start "APC API :8080" cmd /k ""%PHP_EXE%" -S 127.0.0.1:8080 router.php"
)

if not defined LLAMA_EXE (
    echo [!] llama-server.exe not found. Place it in ai_backend\bin\llama-server.exe
) else if not exist "%MODEL_PATH%" (
    echo [!] Qwen3.5-2B GGUF model not found in ai_backend\models\ or HF_HOME cache.
) else (
    start "APC LLM :8082" cmd /k ""%LLAMA_EXE%" %LLM_ARGS%"
)

start "APC AI Backend :8091" cmd /k "uv run --with pymupdf --with opencv-python-headless --with rapidocr-onnxruntime python -u ai_backend\server.py --port 8091 --llm-url http://127.0.0.1:8082"
start "APC Web :5173" cmd /k "npm run dev -- --host 127.0.0.1 --port 5173"

timeout /t 6 >nul
start "" http://127.0.0.1:5173

echo.
echo Web:        http://127.0.0.1:5173
echo API:        http://127.0.0.1:8080
echo AI Backend: http://127.0.0.1:8091
echo LLM:        http://127.0.0.1:8082
echo.
echo Close the 4 server windows to stop everything.
endlocal
